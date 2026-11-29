import argparse
import asyncio
import gc
import json
import queue
import sys
import threading
import time
from pathlib import Path
from types import SimpleNamespace
from typing import Optional, Set, Tuple

ROOT_DIR = Path(__file__).resolve().parent
if str(ROOT_DIR) not in sys.path:
    sys.path.insert(0, str(ROOT_DIR))

import cv2
import numpy as np
import torch
import websockets
from diffusers.models.autoencoder_tiny import AutoencoderTinyOutput
from diffusers.models.vae import DecoderOutput

from realtime_cam_60fps import (
    PRESETS,
    STRENGTH_2STEP,
    GpuPostProcessor,
    OpticalFlowFrameGen,
    TorchCudaStream,
    build_or_load_engine,
    reseed_stream,
    update_stream_prompt_safe,
    update_stream_timesteps,
)
from streamdiffusion.acceleration.tensorrt.utilities import Engine


class SwitchableTRTVAE:
    """Fast ~2.5ms TAESD encoder paired with switchable HD (sd-vae-ft-mse) or Turbo (TAESD) TRT decoder."""

    def __init__(
        self,
        enc_path: str,
        dec_full_path: Optional[str],
        dec_taesd_path: Optional[str],
        cuda_stream: TorchCudaStream,
        use_cuda_graph: bool = True,
        default_mode: str = "hd",
    ) -> None:
        self.stream = cuda_stream
        self.use_cuda_graph = use_cuda_graph
        self.vae_scale_factor = 8
        self.dtype = torch.float16
        self.config = SimpleNamespace(scaling_factor=1.0)

        self.enc = Engine(enc_path)
        self.enc.load()
        self.enc.activate()

        self.dec_full: Optional[Engine] = None
        if dec_full_path and Path(dec_full_path).exists():
            self.dec_full = Engine(dec_full_path)
            self.dec_full.load()
            self.dec_full.activate()

        self.dec_taesd: Optional[Engine] = None
        if dec_taesd_path and Path(dec_taesd_path).exists():
            self.dec_taesd = Engine(dec_taesd_path)
            self.dec_taesd.load()
            self.dec_taesd.activate()

        self.mode = default_mode if (default_mode == "fast" and self.dec_taesd is not None) else (
            "hd" if self.dec_full is not None else "fast"
        )
        self.dec_scale = 0.18215 if self.mode == "hd" else 1.0

    def set_mode(self, mode: str) -> str:
        want = "fast" if mode in ("fast", "turbo", "taesd") else "hd"
        if want == "fast" and self.dec_taesd is not None:
            self.mode = "fast"
            self.dec_scale = 1.0
        elif self.dec_full is not None:
            self.mode = "hd"
            self.dec_scale = 0.18215
        return self.mode

    def encode(self, images: torch.Tensor, **kwargs):
        self.enc.allocate_buffers(
            shape_dict={
                "images": images.shape,
                "latent": (
                    images.shape[0],
                    4,
                    images.shape[2] // self.vae_scale_factor,
                    images.shape[3] // self.vae_scale_factor,
                ),
            },
            device=images.device,
        )
        latents = self.enc.infer({"images": images}, self.stream, use_cuda_graph=self.use_cuda_graph)["latent"]
        return AutoencoderTinyOutput(latents=latents)

    def decode(self, latent: torch.Tensor, **kwargs):
        eng = self.dec_taesd if (self.mode == "fast" and self.dec_taesd is not None) else self.dec_full
        assert eng is not None, "No VAE decoder engine loaded"
        self.enc_or_dec_shape = (
            latent.shape[0],
            3,
            latent.shape[2] * self.vae_scale_factor,
            latent.shape[3] * self.vae_scale_factor,
        )
        eng.allocate_buffers(
            shape_dict={"latent": latent.shape, "images": self.enc_or_dec_shape},
            device=latent.device,
        )
        images = eng.infer({"latent": latent}, self.stream, use_cuda_graph=self.use_cuda_graph)["images"]
        return DecoderOutput(sample=images)


@torch.no_grad()
def infer_frame_hybrid(
    stream,
    cuda_stream: Optional[TorchCudaStream],
    postproc: GpuPostProcessor,
    vae: object,
    frame_bgr: np.ndarray,
    temporal_lock: float,
    sharpen: float,
) -> np.ndarray:
    rgb = cv2.cvtColor(frame_bgr, cv2.COLOR_BGR2RGB)
    inp_u8 = torch.from_numpy(rgb)
    dec_scale = getattr(vae, "dec_scale", 0.18215)

    if cuda_stream is not None:
        with torch.cuda.stream(cuda_stream.torch_stream):
            cam_01 = (
                inp_u8.to(device=stream.device, non_blocking=True)
                .permute(2, 0, 1)
                .unsqueeze(0)
                .to(stream.dtype)
                .mul_(1.0 / 255.0)
            )
            x_in = cam_01 * 2.0 - 1.0
            x_t = stream.encode_image(x_in)
            x_0 = stream.predict_x0_batch(x_t)
            decoded = vae.decode(x_0 / dec_scale, return_dict=False)[0]
            ai_01 = (decoded * 0.5 + 0.5).clamp_(0.0, 1.0)
            final_01 = postproc.process(cam_01, ai_01, temporal_lock=temporal_lock, sharpen_strength=sharpen)
            out_u8 = (final_01[0].permute(1, 2, 0) * 255.0).to(torch.uint8).cpu()
        cuda_stream.synchronize()
    else:
        cam_01 = inp_u8.to(device=stream.device).permute(2, 0, 1).unsqueeze(0).to(stream.dtype).mul_(1.0 / 255.0)
        x_in = cam_01 * 2.0 - 1.0
        x_t = stream.encode_image(x_in)
        x_0 = stream.predict_x0_batch(x_t)
        decoded = vae.decode(x_0 / dec_scale, return_dict=False)[0]
        ai_01 = (decoded * 0.5 + 0.5).clamp_(0.0, 1.0)
        final_01 = postproc.process(cam_01, ai_01, temporal_lock=temporal_lock, sharpen_strength=sharpen)
        out_u8 = (final_01[0].permute(1, 2, 0) * 255.0).to(torch.uint8).cpu()
        torch.cuda.synchronize()

    return cv2.cvtColor(out_u8.numpy(), cv2.COLOR_RGB2BGR)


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
                "gpu": f"{gpu_label} (Direct <1ms)",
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
    parser.add_argument("--vae", type=str, default="full", choices=["full", "tiny"], help="Engine directory VAE base")
    parser.add_argument("--vae-mode", type=str, default="hd", choices=["fast", "hd"], help="hd=~115ms sd-vae-ft-mse crisp studio face, fast=~69ms TAESD (45+ FPS OpticalFlow)")
    parser.add_argument("--cfg", type=str, default="initialize", choices=["initialize", "self", "full", "none"], help="initialize enforces negative prompt cleanly")
    parser.add_argument("--guidance", type=float, default=1.20, help="CFG scale (1.15-1.25 sweet spot)")
    parser.add_argument("--jpeg-quality", type=int, default=86, help="Output JPEG quality (1-100)")
    parser.add_argument("--temporal-lock", type=float, default=0.18, help="Motion-adaptive anti-flicker blend")
    parser.add_argument("--sharpen", type=float, default=0.14, help="Subtle GPU micro-sharpen")
    parser.add_argument("--seed", type=int, default=42, help="Initial identity seed")
    parser.add_argument("--no-framegen", action="store_true", help="Disable Optical-Flow framegen on local path")
    parser.add_argument("--no-trt", action="store_true", help="Fallback to PyTorch without TensorRT")
    parser.add_argument("--dry-run", action="store_true", help="Benchmark both fast/hd modes and exit")
    args = parser.parse_args()

    assert torch.cuda.is_available(), "CUDA GPU tidak terdeteksi!"
    gpu_name = torch.cuda.get_device_name(0)
    print(f"[GPU] {gpu_name} | {args.width}x{args.height} | VAE_MODE={args.vae_mode} | CFG={args.cfg} | TRT={not args.no_trt}")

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

    taesd_dir = ROOT_DIR / "engines_rt" / f"rv51_taesd_{args.width}x{args.height}"
    full_dir = ROOT_DIR / "engines_rt" / f"rv51_lcm_{args.width}x{args.height}_vae-full_bs-3_cfg-initialize_alltac"
    taesd_enc = taesd_dir / "vae_encoder.engine"
    taesd_dec = taesd_dir / "vae_decoder.engine"
    full_dec = full_dir / "vae_decoder.engine"

    if not args.no_trt and cuda_stream is not None and taesd_enc.exists() and (taesd_dec.exists() or full_dec.exists()):
        stream.vae = None
        gc.collect()
        torch.cuda.empty_cache()
        switch_vae = SwitchableTRTVAE(
            enc_path=str(taesd_enc),
            dec_full_path=str(full_dec) if full_dec.exists() else None,
            dec_taesd_path=str(taesd_dec) if taesd_dec.exists() else None,
            cuda_stream=cuda_stream,
            use_cuda_graph=True,
            default_mode=args.vae_mode,
        )
        stream.vae = switch_vae
        # Warmup both decoder paths so CUDA Graphs capture cleanly
        dummy_in = torch.zeros((1, 3, args.height, args.width), device=stream.device, dtype=stream.dtype)
        for m in (("hd", "fast") if args.vae_mode == "fast" else ("fast", "hd")):
            if (m == "hd" and switch_vae.dec_full) or (m == "fast" and switch_vae.dec_taesd):
                switch_vae.set_mode(m)
                with torch.no_grad(), torch.cuda.stream(cuda_stream.torch_stream):
                    for _ in range(4):
                        lt = stream.encode_image(dummy_in)
                        x0 = stream.predict_x0_batch(lt)
                        _ = switch_vae.decode(x0 / switch_vae.dec_scale, return_dict=False)
                cuda_stream.synchronize()
        switch_vae.set_mode(args.vae_mode)
        print(f"[VAE] Switchable TRT active (active={switch_vae.mode}, scale={switch_vae.dec_scale})")
    else:
        setattr(stream.vae, "dec_scale", 1.0 if args.vae == "tiny" else 0.18215)

    DEFAULT_CLEAN_PROMPT = (
        "RAW photo portrait of beautiful 22 year old Indonesian woman, wearing opaque crisp white "
        "crew-neck cotton t-shirt covering shoulders, long sleek black hair, smooth clean glowing skin, "
        "symmetric face, bright clear expressive eyes, soft natural indoor lighting, DSLR 50mm sharp focus, best quality"
    )
    DEFAULT_CLEAN_NEG = (
        "male, man, beard, mustache, stubble, chest hair, masculine jaw, adam's apple, "
        "shirtless, topless, bare chest, bare shoulders, spaghetti straps, tank top, "
        "deformed face, asymmetrical eyes, cross-eyed, ugly, blurry, blotchy skin, grainy, artifacts, low quality"
    )
    update_stream_prompt_safe(stream, DEFAULT_CLEAN_PROMPT, DEFAULT_CLEAN_NEG)
    postproc = GpuPostProcessor(stream.device, stream.dtype)

    if args.dry_run:
        dummy = np.zeros((args.height, args.width, 3), dtype=np.uint8)
        for m in ("fast", "hd"):
            if hasattr(stream.vae, "set_mode"):
                stream.vae.set_mode(m)
            for _ in range(5):
                infer_frame_hybrid(stream, cuda_stream, postproc, stream.vae, dummy, args.temporal_lock, args.sharpen)
            t0 = time.perf_counter()
            for _ in range(30):
                _ = infer_frame_hybrid(stream, cuda_stream, postproc, stream.vae, dummy, args.temporal_lock, args.sharpen)
            ms = (time.perf_counter() - t0) * 1000.0 / 30.0
            print(f"[DRY-RUN:{m}] {ms:.2f} ms/frame ({1000.0 / max(ms, 1.0):.1f} FPS AI)")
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

    # Multi-step DIS Optical-Flow FrameGen thread -> ~45-60 FPS continuous stream on direct local path
    pair_lock = threading.Lock()
    pair_state = {
        "prev": None,
        "curr": None,
        "pair_id": 0,
        "seq": 0,
        "period": 0.070,
        "last_ai_ts": 0.0,
        "step_sent": 2,
    }
    encode_params = [cv2.IMWRITE_JPEG_QUALITY, args.jpeg_quality]
    flowgen = OpticalFlowFrameGen(args.width, args.height)

    def framegen_loop() -> None:
        while not stop_event.is_set():
            if not hub["local_clients"] or args.no_framegen:
                time.sleep(0.02)
                continue
            now = time.perf_counter()
            job = None
            with pair_lock:
                p_img = pair_state["prev"]
                c_img = pair_state["curr"]
                period = max(0.032, pair_state["period"])
                elapsed = now - pair_state["last_ai_ts"]
                substeps = 4 if period > 0.085 else 3
                step_idx = pair_state["step_sent"]
                if p_img is not None and c_img is not None and step_idx < substeps:
                    target_t = (step_idx + 1) / float(substeps)
                    if elapsed >= period * target_t * 0.9:
                        pair_state["step_sent"] = step_idx + 1
                        job = (p_img, c_img, target_t, pair_state["pair_id"], pair_state["seq"])
            if job is not None:
                mid = flowgen.synthesize(job[0], job[1], job[2], job[3])
                ok, enc = cv2.imencode(".jpg", mid, encode_params)
                if ok:
                    with pair_lock:
                        if pair_state["seq"] == job[4]:
                            push_async(hub, "local", enc.tobytes())
                time.sleep(0.002)
            else:
                time.sleep(0.002)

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
                    prompt_txt = str(cmd.get("prompt") or DEFAULT_CLEAN_PROMPT)
                    neg_txt = str(cmd.get("negative_prompt") or DEFAULT_CLEAN_NEG)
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
                elif ctype == "vae_mode" and hasattr(stream.vae, "set_mode"):
                    new_m = stream.vae.set_mode(str(cmd.get("mode", "fast")))
                    postproc.reset()
                    print(f"[VAE_MODE] switched -> {new_m}")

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
                out_bgr = infer_frame_hybrid(
                    stream,
                    cuda_stream,
                    postproc,
                    stream.vae,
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
                    pair_state["step_sent"] = 99 if reset_passthrough else 0
                prev_out = out_bgr
                push_async(hub, "local", enc.tobytes())
            else:
                push_async(hub, "cloud", enc.tobytes())

            sent_frames += 1
            if sent_frames == 1 or sent_frames % 10 == 0:
                ai_fps = round(1000.0 / max(ema_ms, 1.0), 1)
                hub["last_fps"] = ai_fps
                hub["last_ms"] = round(ema_ms, 1)
                if src_target == "local":
                    push_async(hub, "local", json.dumps({
                        "type": "gpu_status",
                        "connected": True,
                        "gpu": f"{gpu_name} (Direct <1ms)",
                        "fps": ai_fps,
                        "inferMs": round(ema_ms, 1),
                    }))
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
