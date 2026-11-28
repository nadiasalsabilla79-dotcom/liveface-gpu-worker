import argparse
import asyncio
import json
import queue
import sys
import threading
import time
from pathlib import Path
from typing import Optional, Set, Tuple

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
    OpticalFlowFrameGen,
    build_or_load_engine,
    infer_single_frame_gpu,
    reseed_stream,
    update_stream_prompt_safe,
    update_stream_timesteps,
)


def start_ws_hub(
    ws_base: str,
    room: str,
    local_port: int,
    gpu_label: str,
    latest_box: dict,
    box_lock: threading.Lock,
    frame_event: threading.Event,
    cmd_queue: "queue.Queue[dict]",
    stop_event: threading.Event,
) -> Tuple[threading.Thread, dict]:
    """Runs BOTH ultra-low-latency local loopback WS (127.0.0.1) and outbound Railway Cloud WSS."""

    sep = "&" if "?" in ws_base else "?"
    gpu_q = gpu_label.replace(" ", "_")
    cloud_url = f"{ws_base}{sep}room={room}&gpu={gpu_q}"

    hub: dict = {
        "loop": None,
        "local_clients": set(),  # type: Set[object]
        "cloud_ws": None,
        "gpu_name": gpu_label,
        "last_fps": 0.0,
        "last_ms": 0.0,
    }

    async def broadcast_local(payload) -> None:
        dead = []
        for c in list(hub["local_clients"]):
            try:
                await c.send(payload)
            except Exception:
                dead.append(c)
        for c in dead:
            hub["local_clients"].discard(c)

    async def send_cloud(payload) -> None:
        cws = hub["cloud_ws"]
        if cws is not None:
            try:
                await cws.send(payload)
            except Exception:
                pass

    async def local_handler(ws) -> None:
        hub["local_clients"].add(ws)
        try:
            await ws.send(json.dumps({
                "type": "gpu_status",
                "connected": True,
                "gpu": f"{gpu_label} (Direct)",
                "fps": hub["last_fps"],
                "inferMs": hub["last_ms"],
            }))
            async for msg in ws:
                if isinstance(msg, bytes):
                    with box_lock:
                        latest_box["jpg"] = msg
                        latest_box["source"] = "local"
                    frame_event.set()
                else:
                    try:
                        cmd = json.loads(msg)
                        if isinstance(cmd, dict):
                            cmd_queue.put(cmd)
                    except json.JSONDecodeError:
                        pass
        except Exception:
            pass
        finally:
            hub["local_clients"].discard(ws)

    async def cloud_bridge() -> None:
        if not ws_base:
            return
        while not stop_event.is_set():
            try:
                print(f"[WS-CLOUD] Connecting to {cloud_url} ...")
                async with websockets.connect(
                    cloud_url,
                    max_size=4_000_000,
                    ping_interval=20,
                    ping_timeout=20,
                    compression=None,
                ) as ws:
                    hub["cloud_ws"] = ws
                    print(f"[CONNECTED] Railway Cloud Bridge ACTIVE ({gpu_label})")
                    async for msg in ws:
                        if isinstance(msg, bytes):
                            # Prefer local direct client when active so double-tabs don't fight
                            if not hub["local_clients"]:
                                with box_lock:
                                    latest_box["jpg"] = msg
                                    latest_box["source"] = "cloud"
                                frame_event.set()
                        else:
                            try:
                                cmd = json.loads(msg)
                                if isinstance(cmd, dict):
                                    cmd_queue.put(cmd)
                            except json.JSONDecodeError:
                                pass
            except Exception as exc:
                hub["cloud_ws"] = None
                if not stop_event.is_set():
                    print(f"[WS-CLOUD] Reconnecting in 2s ({exc})")
                    await asyncio.sleep(2.0)
            finally:
                hub["cloud_ws"] = None

    async def hub_main() -> None:
        hub["loop"] = asyncio.get_running_loop()
        server = None
        if local_port > 0:
            server = await websockets.serve(
                local_handler,
                "127.0.0.1",
                local_port,
                max_size=4_000_000,
                ping_interval=20,
                ping_timeout=20,
                compression=None,
                origins=None,
            )
            print(f"[WS-LOCAL] Direct <1ms Fast-Path READY on ws://127.0.0.1:{local_port}")
        cloud_task = asyncio.create_task(cloud_bridge())
        while not stop_event.is_set():
            await asyncio.sleep(0.2)
        cloud_task.cancel()
        if server is not None:
            server.close()
            await server.wait_closed()

    def runner() -> None:
        asyncio.run(hub_main())

    th = threading.Thread(target=runner, daemon=True)
    th.start()

    # Wait briefly until event loop initializes
    for _ in range(50):
        if hub["loop"] is not None:
            break
        time.sleep(0.02)

    hub["broadcast_local"] = broadcast_local
    hub["send_cloud"] = send_cloud
    return th, hub


def push_async(hub: dict, target: str, payload) -> None:
    loop = hub.get("loop")
    if loop is None or loop.is_closed():
        return
    if target == "local" and hub["local_clients"]:
        asyncio.run_coroutine_threadsafe(hub["broadcast_local"](payload), loop)
    elif target == "cloud" and hub["cloud_ws"] is not None:
        asyncio.run_coroutine_threadsafe(hub["send_cloud"](payload), loop)


def main() -> None:
    parser = argparse.ArgumentParser(
        description="RTX 3060 Ti TensorRT GPU Worker for LiveFace Studio (Direct Local + Railway Cloud Relay)"
    )
    parser.add_argument(
        "--ws",
        type=str,
        default="wss://liveface-studio-production.up.railway.app/ws/worker",
        help="Railway worker WebSocket endpoint (empty string disables cloud bridge)",
    )
    parser.add_argument("--local-port", type=int, default=8765, help="Direct loopback WS port for <1ms latency (0 disables)")
    parser.add_argument("--room", type=str, default="default", help="Relay room name")
    parser.add_argument("--width", type=int, default=512, help="Inference width (default 512, 4:3)")
    parser.add_argument("--height", type=int, default=384, help="Inference height (default 384, 4:3)")
    parser.add_argument("--vae", type=str, default="full", choices=["full", "tiny"], help="full=sd-vae-ft-mse smooth faces")
    parser.add_argument("--cfg", type=str, default="initialize", choices=["initialize", "self", "full", "none"], help="initialize enforces negative prompt cleanly")
    parser.add_argument("--guidance", type=float, default=1.20, help="CFG scale (1.15-1.25 sweet spot)")
    parser.add_argument("--jpeg-quality", type=int, default=86, help="Output JPEG quality (1-100)")
    parser.add_argument("--temporal-lock", type=float, default=0.18, help="Motion-adaptive anti-flicker blend")
    parser.add_argument("--sharpen", type=float, default=0.14, help="Subtle GPU micro-sharpen")
    parser.add_argument("--seed", type=int, default=42, help="Initial identity seed")
    parser.add_argument("--no-framegen", action="store_true", help="Disable 2x Optical-Flow 60 FPS framegen on local path")
    parser.add_argument("--no-trt", action="store_true", help="Fallback to PyTorch without TensorRT")
    parser.add_argument("--dry-run", action="store_true", help="Verify engine load + 1 warmup frame and exit")
    args = parser.parse_args()

    assert torch.cuda.is_available(), "CUDA GPU tidak terdeteksi!"
    gpu_name = torch.cuda.get_device_name(0)
    print(f"[GPU] {gpu_name} | {args.width}x{args.height} | VAE={args.vae} | CFG={args.cfg} | TRT={not args.no_trt}")

    _winmm = False
    if sys.platform == "win32":
        try:
            import ctypes
            ctypes.windll.winmm.timeBeginPeriod(1)
            _winmm = True
        except Exception:
            pass

    stream, cuda_stream = build_or_load_engine(
        steps=2,
        vae_type=args.vae,
        cfg_type=args.cfg,
        guidance_scale=args.guidance,
        use_trt=not args.no_trt,
        use_cuda_graph=True,
        seed=args.seed,
        width=args.width,
        height=args.height,
    )
    postproc = GpuPostProcessor(stream.device, stream.dtype)

    if args.dry_run:
        dummy = np.zeros((args.height, args.width, 3), dtype=np.uint8)
        t0 = time.perf_counter()
        out = infer_single_frame_gpu(stream, cuda_stream, postproc, dummy, args.temporal_lock, args.sharpen)
        ms = (time.perf_counter() - t0) * 1000.0
        print(f"[DRY-RUN] Output {out.shape} in {ms:.2f} ms ({1000.0 / max(ms, 1.0):.1f} FPS)")
        return

    latest_box: dict = {"jpg": None, "source": "local"}
    box_lock = threading.Lock()
    frame_event = threading.Event()
    cmd_queue: "queue.Queue[dict]" = queue.Queue()
    stop_event = threading.Event()

    _, hub = start_ws_hub(
        ws_base=args.ws,
        room=args.room,
        local_port=args.local_port,
        gpu_label=gpu_name,
        latest_box=latest_box,
        box_lock=box_lock,
        frame_event=frame_event,
        cmd_queue=cmd_queue,
        stop_event=stop_event,
    )

    # 2x DIS Optical-Flow FrameGen thread for silky ~50-60 FPS on direct local path
    pair_lock = threading.Lock()
    pair_state = {"prev": None, "curr": None, "pair_id": 0, "seq": 0, "period": 0.042, "last_ai_ts": 0.0, "mid_sent": True}
    encode_params = [cv2.IMWRITE_JPEG_QUALITY, args.jpeg_quality]
    flowgen = OpticalFlowFrameGen(args.width, args.height)

    def framegen_loop() -> None:
        last_seen_seq = 0
        while not stop_event.is_set():
            if not hub["local_clients"] or args.no_framegen:
                time.sleep(0.02)
                continue
            now = time.perf_counter()
            synth_bgr = None
            with pair_lock:
                if (
                    not pair_state["mid_sent"]
                    and pair_state["prev"] is not None
                    and pair_state["curr"] is not None
                    and (now - pair_state["last_ai_ts"]) >= max(0.012, pair_state["period"] * 0.45)
                ):
                    pair_state["mid_sent"] = True
                    p_img = pair_state["prev"]
                    c_img = pair_state["curr"]
                    pid = pair_state["pair_id"]
                    last_seen_seq = pair_state["seq"]
                    synth_bgr = (p_img, c_img, pid)
            if synth_bgr is not None:
                mid = flowgen.synthesize(synth_bgr[0], synth_bgr[1], 0.5, synth_bgr[2])
                ok, enc = cv2.imencode(".jpg", mid, encode_params)
                if ok:
                    with pair_lock:
                        if pair_state["seq"] == last_seen_seq:
                            push_async(hub, "local", enc.tobytes())
                time.sleep(0.004)
            else:
                time.sleep(0.003)

    if not args.no_framegen:
        threading.Thread(target=framegen_loop, daemon=True).start()

    reset_passthrough = False
    ema_ms = 0.0
    sent_frames = 0
    prev_out: Optional[np.ndarray] = None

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
                    print(f"[PROMPT] reset={reset_passthrough} -> {prompt_txt[:85]}")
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
                src_target = latest_box["source"]
                latest_box["jpg"] = None
            if jpg is None:
                continue

            arr = cv2.imdecode(np.frombuffer(jpg, np.uint8), cv2.IMREAD_COLOR)
            if arr is None:
                continue
            if arr.shape[1] != args.width or arr.shape[0] != args.height:
                arr = cv2.resize(arr, (args.width, args.height), interpolation=cv2.INTER_AREA)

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
            ema_ms = ms if ema_ms == 0.0 else (ema_ms * 0.82 + ms * 0.18)

            if src_target == "local":
                with pair_lock:
                    pair_state["prev"] = prev_out if prev_out is not None else out_bgr
                    pair_state["curr"] = out_bgr
                    pair_state["pair_id"] += 1
                    pair_state["seq"] += 1
                    pair_state["period"] = ema_ms / 1000.0
                    pair_state["last_ai_ts"] = time.perf_counter()
                    pair_state["mid_sent"] = reset_passthrough
                prev_out = out_bgr
                push_async(hub, "local", enc.tobytes())
            else:
                push_async(hub, "cloud", enc.tobytes())

            sent_frames += 1
            if sent_frames == 1 or sent_frames % 12 == 0:
                ai_fps = round(1000.0 / max(ema_ms, 1.0), 1)
                hub["last_fps"] = ai_fps
                hub["last_ms"] = round(ema_ms, 1)
                stats_local = json.dumps({
                    "type": "stats" if src_target == "cloud" else "gpu_status",
                    "connected": True,
                    "gpu": f"{gpu_name} (Direct <1ms)" if src_target == "local" else gpu_name,
                    "fps": ai_fps,
                    "inferMs": round(ema_ms, 1),
                })
                if src_target == "local":
                    push_async(hub, "local", stats_local)
                else:
                    push_async(hub, "cloud", json.dumps({
                        "type": "stats",
                        "gpu": gpu_name,
                        "fps": ai_fps,
                        "inferMs": round(ema_ms, 1),
                    }))
    except KeyboardInterrupt:
        print("[STOP] Shutting down GPU worker...")
    finally:
        stop_event.set()
        if _winmm:
            try:
                import ctypes
                ctypes.windll.winmm.timeEndPeriod(1)
            except Exception:
                pass


if __name__ == "__main__":
    main()
