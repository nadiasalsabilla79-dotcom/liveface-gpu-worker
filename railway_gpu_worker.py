import argparse
import asyncio
import json
import queue
import sys
import threading
import time
from pathlib import Path
from typing import Optional

ROOT_DIR = Path(__file__).resolve().parent
if str(ROOT_DIR) not in sys.path:
    sys.path.insert(0, str(ROOT_DIR))

import cv2
import numpy as np
import torch
import websockets

from realtime_cam_60fps import (
    PRESETS,
    STRENGTH_2STEP,
    GpuPostProcessor,
    build_or_load_engine,
    infer_single_frame_gpu,
    reseed_stream,
    update_stream_prompt_safe,
    update_stream_timesteps,
)


def start_ws_bridge(
    ws_base: str,
    room: str,
    gpu_label: str,
    latest_box: dict,
    box_lock: threading.Lock,
    frame_event: threading.Event,
    cmd_queue: "queue.Queue[dict]",
    send_queue: "queue.Queue[object]",
    stop_event: threading.Event,
) -> threading.Thread:
    """Runs outbound WebSocket client in a dedicated thread so TensorRT stays on the main thread."""

    sep = "&" if "?" in ws_base else "?"
    gpu_q = gpu_label.replace(" ", "_")
    ws_url = f"{ws_base}{sep}room={room}&gpu={gpu_q}"

    async def ws_main() -> None:
        while not stop_event.is_set():
            rx_task: Optional[asyncio.Task] = None
            tx_task: Optional[asyncio.Task] = None
            try:
                print(f"[WS] Connecting to {ws_url} ...")
                async with websockets.connect(
                    ws_url,
                    max_size=4_000_000,
                    ping_interval=20,
                    ping_timeout=20,
                ) as ws:
                    print(f"[CONNECTED] Railway GPU Bridge ACTIVE ({gpu_label})")
                    while not send_queue.empty():
                        try:
                            send_queue.get_nowait()
                        except queue.Empty:
                            break

                    async def rx_loop() -> None:
                        async for msg in ws:
                            if isinstance(msg, bytes):
                                with box_lock:
                                    latest_box["jpg"] = msg
                                frame_event.set()
                            else:
                                try:
                                    cmd = json.loads(msg)
                                    if isinstance(cmd, dict):
                                        cmd_queue.put(cmd)
                                except json.JSONDecodeError:
                                    pass

                    async def tx_loop() -> None:
                        while not stop_event.is_set():
                            item = await asyncio.to_thread(send_queue.get)
                            if item is None:
                                break
                            await ws.send(item)

                    rx_task = asyncio.create_task(rx_loop())
                    tx_task = asyncio.create_task(tx_loop())
                    _, pending = await asyncio.wait(
                        {rx_task, tx_task},
                        return_when=asyncio.FIRST_COMPLETED,
                    )
                    for task in pending:
                        task.cancel()
            except Exception as exc:
                if not stop_event.is_set():
                    print(f"[WS] Reconnecting in 2s ({exc})")
                    await asyncio.sleep(2.0)
            finally:
                for task in (rx_task, tx_task):
                    if task and not task.done():
                        task.cancel()

    def runner() -> None:
        asyncio.run(ws_main())

    th = threading.Thread(target=runner, daemon=True)
    th.start()
    return th


def main() -> None:
    parser = argparse.ArgumentParser(
        description="RTX 3060 Ti TensorRT GPU Worker for LiveFace Studio on Railway (0 API Key)"
    )
    parser.add_argument(
        "--ws",
        type=str,
        default="wss://liveface-studio-production.up.railway.app/ws/worker",
        help="Railway worker WebSocket endpoint",
    )
    parser.add_argument("--room", type=str, default="default", help="Relay room name")
    parser.add_argument("--size", type=int, default=384, help="Inference resolution (matches TensorRT engine)")
    parser.add_argument("--jpeg-quality", type=int, default=84, help="Output JPEG quality (1-100)")
    parser.add_argument("--temporal-lock", type=float, default=0.25, help="Motion-adaptive anti-flicker blend")
    parser.add_argument("--sharpen", type=float, default=0.25, help="GPU micro-sharpen strength")
    parser.add_argument("--seed", type=int, default=42, help="Initial identity seed")
    parser.add_argument("--no-trt", action="store_true", help="Fallback to PyTorch without TensorRT")
    parser.add_argument("--dry-run", action="store_true", help="Verify engine load + 1 warmup frame and exit")
    args = parser.parse_args()

    assert torch.cuda.is_available(), "CUDA GPU tidak terdeteksi!"
    gpu_name = torch.cuda.get_device_name(0)
    print(f"[GPU] Detected {gpu_name} | TensorRT={not args.no_trt}")

    stream, cuda_stream = build_or_load_engine(
        size=args.size,
        steps=2,
        vae_type="tiny",
        cfg_type="self",
        guidance_scale=1.15,
        use_trt=not args.no_trt,
        use_cuda_graph=True,
        seed=args.seed,
    )
    postproc = GpuPostProcessor(stream.device, stream.dtype)

    if args.dry_run:
        dummy = np.zeros((args.size, args.size, 3), dtype=np.uint8)
        t0 = time.perf_counter()
        out = infer_single_frame_gpu(stream, cuda_stream, postproc, dummy, args.temporal_lock, args.sharpen)
        ms = (time.perf_counter() - t0) * 1000.0
        print(f"[DRY-RUN] Output {out.shape} in {ms:.2f} ms ({1000.0 / max(ms, 1.0):.1f} FPS)")
        return

    latest_box: dict = {"jpg": None}
    box_lock = threading.Lock()
    frame_event = threading.Event()
    cmd_queue: "queue.Queue[dict]" = queue.Queue()
    send_queue: "queue.Queue[object]" = queue.Queue(maxsize=4)
    stop_event = threading.Event()

    start_ws_bridge(
        ws_base=args.ws,
        room=args.room,
        gpu_label=gpu_name,
        latest_box=latest_box,
        box_lock=box_lock,
        frame_event=frame_event,
        cmd_queue=cmd_queue,
        send_queue=send_queue,
        stop_event=stop_event,
    )

    reset_passthrough = False
    ema_ms = 0.0
    sent_frames = 0
    encode_params = [cv2.IMWRITE_JPEG_QUALITY, args.jpeg_quality]

    try:
        while True:
            while not cmd_queue.empty():
                cmd = cmd_queue.get_nowait()
                ctype = cmd.get("type")
                if ctype == "prompt":
                    reset_passthrough = bool(cmd.get("reset", False))
                    prompt_txt = str(cmd.get("prompt") or PRESETS[0][1])
                    neg_txt = str(cmd.get("negative_prompt") or PRESETS[0][2])
                    update_stream_prompt_safe(stream, prompt_txt, neg_txt)
                    postproc.reset()
                    print(f"[PROMPT] reset={reset_passthrough} -> {prompt_txt[:80]}")
                elif ctype == "strength":
                    idx = max(0, min(len(STRENGTH_2STEP) - 1, int(cmd.get("index", 1))))
                    update_stream_timesteps(stream, STRENGTH_2STEP[idx][1], 50)
                    print(f"[STRENGTH] {STRENGTH_2STEP[idx][0]} ({STRENGTH_2STEP[idx][1]})")
                elif ctype == "reseed":
                    seed_val = int(cmd.get("seed", 42))
                    reseed_stream(stream, seed_val)
                    print(f"[SEED] {seed_val}")

            if not frame_event.wait(timeout=0.05):
                continue
            frame_event.clear()

            with box_lock:
                jpg = latest_box["jpg"]
                latest_box["jpg"] = None
            if jpg is None:
                continue

            arr = cv2.imdecode(np.frombuffer(jpg, np.uint8), cv2.IMREAD_COLOR)
            if arr is None:
                continue
            if arr.shape[0] != args.size or arr.shape[1] != args.size:
                arr = cv2.resize(arr, (args.size, args.size), interpolation=cv2.INTER_AREA)

            t0 = time.perf_counter()
            if reset_passthrough:
                out_bgr = arr
            else:
                out_bgr = infer_single_frame_gpu(
                    stream,
                    cuda_stream,
                    postproc,
                    arr,
                    args.temporal_lock,
                    args.sharpen,
                )

            ok, enc = cv2.imencode(".jpg", out_bgr, encode_params)
            if not ok:
                continue

            ms = (time.perf_counter() - t0) * 1000.0
            ema_ms = ms if ema_ms == 0.0 else (ema_ms * 0.8 + ms * 0.2)

            if send_queue.full():
                try:
                    send_queue.get_nowait()
                except queue.Empty:
                    pass
            send_queue.put_nowait(enc.tobytes())

            sent_frames += 1
            if sent_frames == 1 or sent_frames % 12 == 0:
                stats_msg = json.dumps({
                    "type": "stats",
                    "gpu": gpu_name,
                    "fps": round(1000.0 / max(ema_ms, 1.0), 1),
                    "inferMs": round(ema_ms, 1),
                })
                if not send_queue.full():
                    send_queue.put_nowait(stats_msg)
    except KeyboardInterrupt:
        print("[STOP] Shutting down GPU worker...")
    finally:
        stop_event.set()
        try:
            send_queue.put_nowait(None)
        except queue.Full:
            pass


if __name__ == "__main__":
    main()
