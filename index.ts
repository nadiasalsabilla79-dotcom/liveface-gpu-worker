// 100% Railway Bun Service — LiveFace Studio + NVIDIA GPU WebSocket Relay (0 API Key)
// Combines Railway HTTPS Web Studio with any NVIDIA GPU worker (RTX 3060 Ti local or Colab/Kaggle T4 Cloud GPU)
// for 100% prompt-only real-time full-body, hair, clothing, and face transformation.

interface StudioConfig {
  style: "natural" | "anime" | "cyberpunk" | "noir" | "thermal" | "golden" | "sketch" | "hologram";
  background: "none" | "blur" | "neon_city" | "beach" | "galaxy" | "studio" | "matrix";
  meshMode: "off" | "wireframe" | "contours" | "hologram";
  meshColor: string;
  accessory: "none" | "sunglasses" | "visor" | "glow_eyes" | "blush";
  beautySmooth: number;
  reset: boolean;
  summary: string;
  clipPrompt: string;
  negativePrompt: string;
}

const ID_PHRASES: [string, string][] = [
  ["seluruh badan", "full upper body and face"],
  ["rambut panjang pirang", "long wavy blonde hair"],
  ["rambut panjang hitam", "long silky black hair"],
  ["rambut panjang ungu", "long lavender purple hair"],
  ["rambut panjang merah", "long crimson red hair"],
  ["rambut panjang putih", "long silver white hair"],
  ["rambut panjang bergelombang", "long wavy hair"],
  ["rambut panjang lurus", "long straight hair"],
  ["rambut panjang", "long flowing hair"],
  ["rambut pendek", "short hair"],
  ["rambut pirang", "blonde hair"],
  ["rambut hitam", "black hair"],
  ["rambut putih", "silver white hair"],
  ["jaket kulit", "black leather jacket"],
  ["jas hitam", "sharp black tailored tuxedo suit with white dress shirt"],
  ["gaun merah", "elegant red evening dress"],
  ["gaun putih", "stylish white dress"],
  ["baju putih", "white stylish top"],
  ["baju hitam", "black fitted outfit"],
  ["kaos putih", "white t-shirt"],
  ["kaos hitam", "black t-shirt"],
  ["kacamata hitam", "black sunglasses"],
  ["kota neon", "cyberpunk neon city background at night"],
  ["pantai senja", "tropical beach at golden sunset"],
  ["matahari terbenam", "golden sunset lighting"],
  ["lukisan minyak", "oil painting style"],
  ["cat air", "watercolor painting style"],
  ["gaya anime", "japanese anime style"],
  ["kartun anime", "japanese anime character"],
  ["ksatria baja", "medieval knight in ornate steel armor"],
  ["wanita muda", "beautiful 22 year old young woman, feminine face and slender shoulders"],
  ["cewek cantik", "beautiful 22 year old woman, feminine face and slim shoulders"],
  ["wanita korea", "beautiful young Korean woman, glossy hair, delicate feminine features"],
  ["wanita indonesia", "beautiful 22 year old Indonesian woman, natural skin pores"],
  ["pria tua", "older man with deep wrinkles and wise eyes"],
  ["cowok ganteng", "handsome young man"],
  ["wajah terluka dan berdarah", "bruised injured face with realistic blood streaks and scratches"],
  ["wajahnya terluka dan berdarah", "bruised injured face with realistic blood streaks and scratches"],
  ["wajah terluka", "bruised scratched face"],
  ["ubah seluruh badan menjadi", "transform entire person and body into"],
  ["ubah seluruh badan jadi", "transform entire person and body into"],
  ["ubah menjadi", "transform into"],
  ["ubah jadi", "transform into"],
  ["ganti baju jadi", "wearing"],
  ["ganti jadi", "transform into"],
  ["pakai baju", "wearing"],
  ["memakai", "wearing"],
  ["pakai", "wearing"],
  ["rambut keriting", "curly voluminous hair"],
  ["rambut bergelombang", "wavy flowing hair"],
  ["pakai hijab", "wearing stylish silk hijab"],
  ["berhijab", "wearing stylish silk hijab"],
  ["pria berkumis", "mature man with neat mustache"],
  ["pria berjenggot", "mature man with short beard"],
  ["pahlawan super", "superhero in detailed armored suit"],
  ["dasi hitam", "black necktie"],
  ["latar belakang", "background"],
];

const ID_WORDS: Record<string, string> = {
  ubah: "transform",
  ganti: "change",
  buat: "make",
  jadi: "into",
  menjadi: "into",
  seluruh: "entire",
  badan: "body",
  tubuh: "body",
  wajah: "face",
  wajahnya: "face",
  rambut: "hair",
  rambutnya: "hair",
  baju: "outfit",
  pakaian: "clothing",
  kaos: "t-shirt",
  kemeja: "dress shirt",
  jaket: "jacket",
  jas: "suit",
  dasi: "necktie",
  gaun: "dress",
  rok: "skirt",
  hijab: "silk hijab",
  topi: "hat",
  kacamata: "glasses",
  wanita: "young woman, feminine face and shoulders",
  cewek: "young woman, feminine face and shoulders",
  perempuan: "young woman",
  pria: "man",
  cowok: "young man",
  cantik: "beautiful",
  ganteng: "handsome",
  muda: "young",
  tua: "old",
  panjang: "long",
  pendek: "short",
  keriting: "curly",
  bergelombang: "wavy",
  hitam: "black",
  putih: "white",
  merah: "red",
  biru: "blue",
  hijau: "green",
  kuning: "yellow",
  pirang: "blonde",
  coklat: "brown",
  ungu: "purple",
  pink: "pink",
  emas: "gold",
  perak: "silver",
  pantai: "tropical beach",
  hutan: "forest",
  gunung: "mountains",
  malam: "night",
  siang: "daylight",
  kantor: "modern office",
  angkasa: "outer space",
  galaksi: "glowing galaxy",
  astronot: "astronaut in detailed sci-fi space suit",
  robot: "futuristic cyborg robot in metallic armor",
  ksatria: "medieval knight in steel armor",
  samurai: "samurai warrior in ornate Japanese armor",
  ninja: "futuristic stealth ninja in dark tactical suit",
  dokter: "doctor in white medical coat with stethoscope",
  polisi: "police officer in tactical uniform",
  pahlawan: "superhero in detailed costume",
  putri: "fantasy princess in royal gown",
  raja: "royal king in ornate cloak and crown",
  kartun: "3d pixar cartoon",
  komik: "comic book illustration",
  berdarah: "bleeding with realistic blood",
  terluka: "injured bruised",
  dan: "and",
  dengan: "with",
  di: "in",
  yang: "",
  lebih: "more",
  banyak: "heavy",
  background: "background",
  latar: "background",
};

const ID_MARKERS = new Set([
  "ubah", "ganti", "buat", "jadi", "menjadi", "seluruh", "badan", "tubuh",
  "rambut", "baju", "wajah", "wajahnya", "pakai", "memakai", "wanita", "cewek",
  "pria", "cowok", "hitam", "putih", "merah", "biru", "pirang", "panjang",
  "pendek", "keriting", "latar", "pantai", "malam", "kacamata", "jaket", "jas",
  "dasi", "gaun", "hijab", "cantik", "berdarah", "terluka", "dengan", "dan",
  "yang", "lebih", "ke", "di", "samurai", "astronot", "dokter", "polisi",
]);

function translateToClip(rawPrompt: string): { clipPrompt: string; negativePrompt: string } {
  const text = (rawPrompt || "").trim();
  if (!text) {
    return {
      clipPrompt: "RAW candid live webcam video of a person, realistic human skin texture, natural indoor lighting, sharp focus",
      negativePrompt: "blurry, deformed, distorted eyes, extra limbs, mutated hands, low quality, oversaturated",
    };
  }

  let out = text.toLowerCase();
  const tokens = out.match(/[a-zA-Z]+/g) || [];
  const isIndonesian = tokens.some((t) => ID_MARKERS.has(t));

  if (isIndonesian) {
    for (const [src, dst] of ID_PHRASES) {
      const re = new RegExp(`\\b${src.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "gi");
      out = out.replace(re, dst);
    }
    out = out
      .split(/([a-zA-Z0-9'-]+)/)
      .map((tok) => {
        const low = tok.toLowerCase();
        return Object.prototype.hasOwnProperty.call(ID_WORDS, low) ? ID_WORDS[low] : tok;
      })
      .join("")
      .replace(/\s+/g, " ")
      .replace(/^[ ,.]+|[ ,.]+$/g, "");
  } else {
    out = text;
  }

  const low = out.toLowerCase();
  const isStylized = /\b(anime|cartoon|pixar|disney|comic|manga|painting|watercolor|sketch|cyberpunk|robot|cyborg|illustration|hologram|3d|neon)\b/i.test(low);
  const wantsFemale = /\b(woman|girl|female|lady|dress|blouse|queen|princess|korean|indonesian woman)\b/i.test(low);
  const wantsMale = /\b(man|male|boy|guy|beard|mustache|tuxedo|knight|king)\b/i.test(low) && !wantsFemale;

  let clipPrompt = "";
  let negativePrompt = "deformed, distorted eyes, extra limbs, mutated hands, blurry, low quality, bad anatomy, oversaturated";

  if (isStylized) {
    clipPrompt = `${out}, crisp high detail, dramatic lighting, live camera framing, sharp focus`;
    negativePrompt += ", text, watermark";
  } else {
    clipPrompt = `RAW candid live webcam video, ${out}, realistic human skin pores, authentic natural indoor lighting, DSLR sharp focus`;
    negativePrompt = `plastic skin, waxy, airbrushed, anime, cartoon, 3d render, painting, cgi, ${negativePrompt}`;
  }

  if (wantsFemale) {
    negativePrompt = `male, man, beard, mustache, stubble, masculine jaw, adam's apple, ${negativePrompt}`;
  } else if (wantsMale) {
    negativePrompt = `female, woman, makeup, lipstick, ${negativePrompt}`;
  }

  return { clipPrompt, negativePrompt };
}

export function parsePrompt(rawPrompt: string): StudioConfig {
  const text = (rawPrompt || "").trim();
  const low = text.toLowerCase();
  const { clipPrompt, negativePrompt } = translateToClip(text);

  const cfg: StudioConfig = {
    style: "natural",
    background: "none",
    meshMode: "off",
    meshColor: "#00f5ff",
    accessory: "none",
    beautySmooth: 0.2,
    reset: false,
    summary: "",
    clipPrompt,
    negativePrompt,
  };

  if (!text || /\b(reset|normal|asli|default|clear|bersihkan|hapus efek|matikan)\b/i.test(low)) {
    cfg.beautySmooth = 0;
    cfg.reset = true;
    cfg.summary = "Reset ke kamera asli";
    return cfg;
  }

  const tags: string[] = [];
  if (/\b(hologram|holo|scifi scan)\b/i.test(low)) {
    cfg.style = "hologram"; cfg.meshMode = "hologram"; tags.push("Hologram");
  } else if (/\b(anime|kartun|cartoon|manga|komik|2d)\b/i.test(low)) {
    cfg.style = "anime"; tags.push("Anime/Cel");
  } else if (/\b(cyberpunk|cyber|neon|futuristik|robot|cyborg)\b/i.test(low)) {
    cfg.style = "cyberpunk"; tags.push("Cyberpunk");
  } else if (/\b(noir|hitam putih|bw|monokrom)\b/i.test(low)) {
    cfg.style = "noir"; tags.push("Noir B&W");
  } else if (/\b(thermal|panas|infrared)\b/i.test(low)) {
    cfg.style = "thermal"; tags.push("Thermal");
  } else if (/\b(golden|senja|sunset|hangat|cinematic)\b/i.test(low)) {
    cfg.style = "golden"; tags.push("Golden Hour");
  } else if (/\b(sketch|sketsa|pensil|pencil)\b/i.test(low)) {
    cfg.style = "sketch"; tags.push("Sketch");
  }

  if (/\b(wireframe|mesh|jaring|grid|tracking|scan)\b/i.test(low)) {
    cfg.meshMode = "wireframe"; tags.push("Wireframe");
  }
  if (/\b(kota|city|tokyo|malam)\b/i.test(low)) cfg.background = "neon_city";
  else if (/\b(pantai|beach|laut)\b/i.test(low)) cfg.background = "beach";
  else if (/\b(angkasa|space|galaxy|galaksi)\b/i.test(low)) cfg.background = "galaxy";
  else if (/\b(matrix|hacker)\b/i.test(low)) cfg.background = "matrix";

  if (/\b(visor|robot|cyborg)\b/i.test(low)) cfg.accessory = "visor";
  else if (/\b(kacamata|sunglasses)\b/i.test(low)) cfg.accessory = "sunglasses";
  else if (/\b(blush|imut|cute)\b/i.test(low)) cfg.accessory = "blush";

  cfg.summary = tags.length > 0 ? `${tags.join(" · ")} | CLIP: ${clipPrompt.slice(0, 72)}` : `CLIP: ${clipPrompt.slice(0, 90)}`;
  return cfg;
}

// =========================================================================
// WebSocket GPU Worker Relay Rooms (100% Outbound-Friendly through Railway)
// =========================================================================
interface WSData {
  role: "worker" | "client";
  room: string;
  gpuName?: string;
}

interface RoomState {
  worker: any | null;
  gpuName: string;
  gpuFps: number;
  inferMs: number;
  clients: Set<any>;
  lastPrompt: { prompt: string; negative_prompt: string; reset?: boolean } | null;
  lastStrength: number | null;
  lastSeed: number | null;
}

const rooms = new Map<string, RoomState>();

function getRoom(name: string): RoomState {
  const key = (name || "default").slice(0, 48);
  let r = rooms.get(key);
  if (!r) {
    r = {
      worker: null,
      gpuName: "",
      gpuFps: 0,
      inferMs: 0,
      clients: new Set(),
      lastPrompt: null,
      lastStrength: null,
      lastSeed: null,
    };
    rooms.set(key, r);
  }
  return r;
}

function broadcastStatus(roomName: string) {
  const r = getRoom(roomName);
  const msg = JSON.stringify({
    type: "gpu_status",
    connected: r.worker !== null,
    gpu: r.gpuName,
    fps: r.gpuFps,
    inferMs: r.inferMs,
    room: roomName,
  });
  for (const c of r.clients) {
    try { c.send(msg); } catch { r.clients.delete(c); }
  }
}

function buildCloudWorkerScript(wsHost: string, proto: string): string {
  const wsScheme = proto === "https" ? "wss" : "ws";
  const httpScheme = proto === "https" ? "https" : "http";
  return `# One-Cell Free Cloud NVIDIA GPU Worker (Google Colab T4 / Kaggle T4)
# Jalankan script ini di Google Colab / Kaggle (Runtime -> T4 GPU), 0 API key.
# Otomatis terhubung ke Railway (${wsScheme}://${wsHost}/ws/worker)
# untuk 100% prompt -> ubah seluruh badan, rambut, baju, dan wajah secara live!

import asyncio, json, subprocess, sys, threading, time
import cv2, numpy as np

RAILWAY_HOST = "${wsHost}"
WS_SCHEME = "${wsScheme}"

def setup():
    pkgs = [
        "git+https://github.com/cumulo-autumn/StreamDiffusion.git@main#egg=streamdiffusion",
        "diffusers==0.24.0",
        "huggingface_hub==0.25.2",
        "transformers==4.35.2",
        "accelerate==0.24.0",
        "peft==0.6.0",
        "omegaconf",
        "websockets",
    ]
    subprocess.check_call([sys.executable, "-m", "pip", "install", "-q", *pkgs])

try:
    import torch, websockets
    from huggingface_hub import hf_hub_download
    from diffusers import StableDiffusionPipeline, AutoencoderTiny
    from streamdiffusion import StreamDiffusion
except ImportError:
    setup()
    import torch, websockets
    from huggingface_hub import hf_hub_download
    from diffusers import StableDiffusionPipeline, AutoencoderTiny
    from streamdiffusion import StreamDiffusion

assert torch.cuda.is_available(), "Aktifkan GPU T4 di Runtime -> Change runtime type terlebih dahulu!"
gpu_name = torch.cuda.get_device_name(0)
print(f"[GPU] Loaded {gpu_name}")

ckpt_path = hf_hub_download(
    repo_id="SG161222/Realistic_Vision_V5.1_noVAE",
    filename="Realistic_Vision_V5.1_fp16-no-ema.safetensors",
)
pipe = StableDiffusionPipeline.from_single_file(
    ckpt_path,
    torch_dtype=torch.float16,
    load_safety_checker=False,
    use_safetensors=True,
)
pipe.vae = AutoencoderTiny.from_pretrained("madebyollin/taesd", torch_dtype=torch.float16)
pipe = pipe.to(device="cuda", dtype=torch.float16)

STRENGTH_TABLE = [[34, 45], [27, 42], [22, 38], [17, 34]]
stream = StreamDiffusion(
    pipe,
    t_index_list=STRENGTH_TABLE[1],
    torch_dtype=torch.float16,
    width=384,
    height=384,
    do_add_noise=True,
    frame_buffer_size=1,
    use_denoising_batch=True,
    cfg_type="self",
)
stream.load_lcm_lora()
stream.fuse_lora()
stream.unload_lora_weights()

DEFAULT_PROMPT = "RAW candid live webcam video of a beautiful 22 year old Indonesian woman, long silky black hair, realistic skin, sharp focus"
DEFAULT_NEG = "male, man, beard, mustache, stubble, blurry, deformed, cartoon, anime, low quality"
stream.prepare(
    prompt=DEFAULT_PROMPT,
    negative_prompt=DEFAULT_NEG,
    num_inference_steps=50,
    guidance_scale=1.15,
    delta=1.0,
    seed=42,
)

@torch.no_grad()
def update_prompt_safe(prompt: str, negative_prompt: str) -> None:
    stream.update_prompt(prompt or DEFAULT_PROMPT)

def update_timesteps_safe(t_list) -> None:
    stream.t_list = list(t_list)
    stream.scheduler.set_timesteps(50, stream.device)
    stream.timesteps = stream.scheduler.timesteps.to(stream.device)
    sub_ts = [stream.timesteps[t] for t in stream.t_list]
    stream.sub_timesteps = sub_ts
    sub_t = torch.tensor(sub_ts, dtype=torch.long, device=stream.device)
    stream.sub_timesteps_tensor = torch.repeat_interleave(sub_t, repeats=stream.frame_bff_size if stream.use_denoising_batch else 1, dim=0)
    c_skip_l, c_out_l, a_l, b_l = [], [], [], []
    for ts in sub_ts:
        cs, co = stream.scheduler.get_scalings_for_boundary_condition_discrete(ts)
        c_skip_l.append(torch.as_tensor(cs, device=stream.device))
        c_out_l.append(torch.as_tensor(co, device=stream.device))
        a_l.append(stream.scheduler.alphas_cumprod[ts].sqrt())
        b_l.append((1 - stream.scheduler.alphas_cumprod[ts]).sqrt())
    stream.c_skip = torch.stack(c_skip_l).view(len(t_list), 1, 1, 1).to(dtype=stream.dtype, device=stream.device)
    stream.c_out = torch.stack(c_out_l).view(len(t_list), 1, 1, 1).to(dtype=stream.dtype, device=stream.device)
    a = torch.stack(a_l).view(len(t_list), 1, 1, 1).to(dtype=stream.dtype, device=stream.device)
    b = torch.stack(b_l).view(len(t_list), 1, 1, 1).to(dtype=stream.dtype, device=stream.device)
    stream.alpha_prod_t_sqrt = torch.repeat_interleave(a, repeats=stream.frame_bff_size if stream.use_denoising_batch else 1, dim=0)
    stream.beta_prod_t_sqrt = torch.repeat_interleave(b, repeats=stream.frame_bff_size if stream.use_denoising_batch else 1, dim=0)

@torch.no_grad()
def reseed_safe(seed: int) -> None:
    gen = torch.Generator(device="cpu").manual_seed(int(seed))
    stream.init_noise = torch.randn((stream.batch_size, 4, stream.latent_height, stream.latent_width), generator=gen).to(device=stream.device, dtype=stream.dtype)
    stream.stock_noise = torch.zeros_like(stream.init_noise)

@torch.no_grad()
def infer_bgr(bgr: np.ndarray) -> np.ndarray:
    rgb = cv2.cvtColor(cv2.resize(bgr, (384, 384)), cv2.COLOR_BGR2RGB)
    x_in = torch.from_numpy(rgb).to(device="cuda", dtype=torch.float16).permute(2, 0, 1).unsqueeze(0).mul_(1.0 / 127.5).sub_(1.0)
    x_t = stream.encode_image(x_in)
    x_0 = stream.predict_x0_batch(x_t)
    out = stream.decode_image(x_0)
    out_u8 = ((out[0].permute(1, 2, 0) * 0.5 + 0.5).clamp_(0.0, 1.0) * 255.0).to(torch.uint8).cpu().numpy()
    return cv2.cvtColor(out_u8, cv2.COLOR_RGB2BGR)

# Warmup
dummy_bgr = np.zeros((384, 384, 3), dtype=np.uint8)
for _ in range(4):
    _ = infer_bgr(dummy_bgr)
print(f"[READY] Membuka koneksi ke ${httpScheme}://${wsHost}...")

async def run():
    ws_url = f"{WS_SCHEME}://{RAILWAY_HOST}/ws/worker?room=default&gpu=" + gpu_name.replace(" ", "_")
    while True:
        latest_jpg = None
        lock = threading.Lock()
        state = {"prompt": DEFAULT_PROMPT, "neg": DEFAULT_NEG, "dirty_prompt": False, "dirty_strength": None, "dirty_seed": None, "reset": False}
        rx_task = None
        try:
            async with websockets.connect(ws_url, max_size=4_000_000, ping_interval=20, ping_timeout=20) as ws:
                print(f"[CONNECTED] Railway GPU Bridge ACTIVE -> {ws_url}")
                async def rx_loop():
                    nonlocal latest_jpg
                    async for msg in ws:
                        if isinstance(msg, bytes):
                            with lock:
                                latest_jpg = msg
                        else:
                            cmd = json.loads(msg)
                            t = cmd.get("type")
                            if t == "prompt":
                                state["reset"] = bool(cmd.get("reset", False))
                                state["prompt"] = cmd.get("prompt", DEFAULT_PROMPT)
                                state["neg"] = cmd.get("negative_prompt", DEFAULT_NEG)
                                state["dirty_prompt"] = True
                            elif t == "strength":
                                idx = max(0, min(3, int(cmd.get("index", 1))))
                                state["dirty_strength"] = STRENGTH_TABLE[idx]
                            elif t == "reseed":
                                state["dirty_seed"] = int(cmd.get("seed", 42))

                rx_task = asyncio.create_task(rx_loop())
                sent_frames = 0
                ema_ms = 0.0
                while not rx_task.done():
                    with lock:
                        jpg = latest_jpg
                        latest_jpg = None
                    if jpg is None:
                        await asyncio.sleep(0.004)
                        continue
                    if state["dirty_strength"] is not None:
                        update_timesteps_safe(state["dirty_strength"])
                        state["dirty_strength"] = None
                    if state["dirty_seed"] is not None:
                        reseed_safe(state["dirty_seed"])
                        state["dirty_seed"] = None
                    if state["dirty_prompt"]:
                        state["dirty_prompt"] = False
                        update_prompt_safe(state["prompt"], state["neg"])

                    t0 = time.perf_counter()
                    arr = cv2.imdecode(np.frombuffer(jpg, np.uint8), cv2.IMREAD_COLOR)
                    if arr is None:
                        continue
                    out_bgr = cv2.resize(arr, (384, 384)) if state["reset"] else infer_bgr(arr)
                    ok, enc = cv2.imencode(".jpg", out_bgr, [cv2.IMWRITE_JPEG_QUALITY, 84])
                    if ok:
                        ms = (time.perf_counter() - t0) * 1000.0
                        ema_ms = ms if ema_ms == 0 else (ema_ms * 0.8 + ms * 0.2)
                        await ws.send(enc.tobytes())
                        sent_frames += 1
                        if sent_frames == 1 or sent_frames % 10 == 0:
                            await ws.send(json.dumps({
                                "type": "stats",
                                "gpu": gpu_name,
                                "fps": round(1000.0 / max(ema_ms, 1.0), 1),
                                "inferMs": round(ema_ms, 1),
                            }))
        except Exception as exc:
            print(f"[RECONNECT] {exc} — mencoba ulang 2 detik...")
            await asyncio.sleep(2.0)
        finally:
            if rx_task and not rx_task.done():
                rx_task.cancel()

try:
    asyncio.run(run())
except RuntimeError:
    import nest_asyncio
    nest_asyncio.apply()
    asyncio.get_event_loop().run_until_complete(run())
`;
}

function buildColabNotebook(wsHost: string, proto: string): string {
  const httpScheme = proto === "https" ? "https" : "http";
  const url = `${httpScheme}://${wsHost}/api/cloud-gpu-worker.py`;
  const nb = {
    nbformat: 4,
    nbformat_minor: 0,
    metadata: {
      colab: {
        provenance: [],
        gpuType: "T4",
      },
      kernelspec: {
        name: "python3",
        display_name: "Python 3",
      },
      language_info: {
        name: "python",
      },
      accelerator: "GPU",
    },
    cells: [
      {
        cell_type: "markdown",
        metadata: {},
        source: [
          "# LiveFace Studio — Free Cloud NVIDIA T4 GPU Worker (0 API Key)\n",
          "1. Pastikan **Runtime -> Change runtime type -> T4 GPU** aktif.\n",
          "2. Tekan Play (▶) pada sel di bawah ini.\n",
          `3. Buka studio live: ${httpScheme}://${wsHost}\n`,
        ],
      },
      {
        cell_type: "code",
        execution_count: null,
        metadata: {},
        outputs: [],
        source: [
          "!nvidia-smi\n",
          `!curl -sL ${url} -o worker.py && python -u worker.py\n`,
        ],
      },
    ],
  };
  return JSON.stringify(nb, null, 2);
}

const HTML_PAGE = `<!DOCTYPE html>
<html lang="id">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>LiveFace Studio — 100% Prompt-Only Full Body · Railway + GPU</title>
<style>
  :root {
    --bg: #ffffff;
    --surface: #f4f5f7;
    --surface2: #ffffff;
    --border: #e5e7eb;
    --text: #111827;
    --muted: #6b7280;
    --primary: #2548f6;
    --primary-hover: #1d3bd8;
    --ok-bg: #ecfdf5;
    --ok-fg: #047857;
    --ok-bd: #a7f3d0;
    --warn-bg: #fef3c7;
    --warn-fg: #92400e;
    --warn-bd: #fde68a;
  }
  body.dark {
    --bg: #0b0d12;
    --surface: #141821;
    --surface2: #1c2230;
    --border: #262e40;
    --text: #f3f4f6;
    --muted: #9ca3af;
    --ok-bg: #052e16;
    --ok-fg: #4ade80;
    --ok-bd: #166534;
    --warn-bg: #451a03;
    --warn-fg: #fbbf24;
    --warn-bd: #92400e;
  }
  * { box-sizing: border-box; }
  body {
    margin: 0;
    background: var(--bg);
    color: var(--text);
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Inter, Roboto, sans-serif;
    min-height: 100vh;
    display: flex;
    flex-direction: column;
  }
  header {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    padding: 12px 24px;
    border-bottom: 1px solid var(--border);
  }
  .brand { display: flex; align-items: center; gap: 10px; font-weight: 700; font-size: 16px; }
  .brand-star { color: var(--primary); font-size: 20px; line-height: 1; }
  .pill {
    font-size: 12px; font-weight: 600; padding: 4px 10px; border-radius: 999px;
    border: 1px solid var(--border); background: var(--surface); color: var(--text);
  }
  .pill.ok { background: var(--ok-bg); color: var(--ok-fg); border-color: var(--ok-bd); }
  .pill.warn { background: var(--warn-bg); color: var(--warn-fg); border-color: var(--warn-bd); }
  .badges { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
  main {
    width: 100%; max-width: 1360px; margin: 0 auto;
    padding: 18px 24px 28px; display: flex; flex-direction: column; gap: 16px; flex: 1;
  }
  .dual-stage { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; width: 100%; }
  @media (max-width: 860px) { .dual-stage { grid-template-columns: 1fr; } }
  .video-card {
    position: relative; aspect-ratio: 16 / 10; background: #101218;
    border-radius: 20px; overflow: hidden; border: 1px solid var(--border);
    display: flex; align-items: center; justify-content: center;
  }
  .video-card video, .video-card canvas { width: 100%; height: 100%; object-fit: cover; display: block; }
  .video-card video.mirror { transform: scaleX(-1); }
  .start-overlay {
    position: absolute; inset: 0; display: flex; flex-direction: column;
    align-items: center; justify-content: center; gap: 12px;
    background: repeating-conic-gradient(#1f2430 0% 25%, #191d27 0% 50%) 50% / 28px 28px;
    z-index: 5; padding: 20px; text-align: center;
  }
  .start-overlay.hidden { display: none; }
  .start-btn {
    height: 46px; padding: 0 24px; border-radius: 999px; border: none;
    background: var(--primary); color: #fff; font-size: 14px; font-weight: 700; cursor: pointer;
    box-shadow: 0 8px 24px rgba(37, 72, 246, 0.35);
  }
  .start-btn:hover { background: var(--primary-hover); }
  .demo-btn {
    height: 36px; padding: 0 16px; border-radius: 999px;
    border: 1px solid rgba(255,255,255,0.22); background: rgba(0,0,0,0.45);
    color: #e5e7eb; font-size: 12.5px; font-weight: 600; cursor: pointer;
  }
  .overlay-tag {
    position: absolute; top: 14px; left: 14px; background: rgba(0,0,0,0.48);
    backdrop-filter: blur(6px); color: #fff; font-size: 12px; font-weight: 600;
    padding: 5px 11px; border-radius: 999px; z-index: 4;
  }
  .overlay-watermark {
    position: absolute; top: 14px; right: 14px; background: rgba(0,0,0,0.48);
    backdrop-filter: blur(6px); color: #fff; font-size: 11px; font-weight: 700;
    padding: 5px 10px; border-radius: 999px; letter-spacing: 0.4px; z-index: 4;
  }
  .expand-btn {
    position: absolute; top: 14px; left: 14px; width: 38px; height: 38px;
    border-radius: 999px; border: none; background: rgba(0,0,0,0.48);
    backdrop-filter: blur(6px); color: #fff; cursor: pointer;
    display: flex; align-items: center; justify-content: center; z-index: 4;
  }
  .prompt-wrap {
    width: 100%; max-width: 780px; margin: 2px auto 0;
    background: var(--surface); border: 1px solid var(--border);
    border-radius: 16px; padding: 12px 14px; display: flex; flex-direction: column; gap: 10px;
  }
  .prompt-wrap textarea {
    width: 100%; min-height: 58px; border: none; outline: none; resize: none;
    background: transparent; color: var(--text); font-family: inherit; font-size: 15px; line-height: 1.45;
  }
  .prompt-actions { display: flex; align-items: center; justify-content: space-between; gap: 10px; }
  .status-hint {
    font-size: 12px; color: var(--muted); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; flex: 1;
  }
  .send-btn {
    width: 46px; height: 46px; border-radius: 999px; border: none;
    background: var(--primary); color: #fff; font-size: 20px; font-weight: 700;
    cursor: pointer; display: inline-flex; align-items: center; justify-content: center; flex-shrink: 0;
  }
  .send-btn:hover { background: var(--primary-hover); }
  .presets-row {
    display: flex; flex-wrap: wrap; justify-content: center; gap: 8px; max-width: 980px; margin: 0 auto;
  }
  .chip-btn {
    border: 1px solid var(--border); background: var(--surface); color: var(--text);
    border-radius: 999px; padding: 7px 14px; font-size: 12.5px; font-weight: 600; cursor: pointer;
  }
  .chip-btn:hover { border-color: var(--primary); }
  .chip-btn.active { background: var(--primary); border-color: var(--primary); color: #fff; }
  .mini-bar {
    display: flex; flex-wrap: wrap; align-items: center; justify-content: center; gap: 8px;
  }
  .small-btn, select {
    height: 34px; border-radius: 8px; border: 1px solid var(--border);
    background: var(--surface); color: var(--text); padding: 0 10px;
    font-size: 12.5px; font-weight: 600; cursor: pointer;
  }
  .small-btn.active { background: var(--primary); border-color: var(--primary); color: #fff; }
  dialog {
    max-width: 720px; width: 92%; border-radius: 16px; border: 1px solid var(--border);
    background: var(--bg); color: var(--text); padding: 20px;
  }
  dialog pre {
    background: #0f172a; color: #e2e8f0; padding: 12px; border-radius: 10px;
    overflow: auto; max-height: 280px; font-size: 12px;
  }
</style>
</head>
<body>
<header>
  <div class="brand">
    <span class="brand-star">✦</span>
    <span>LiveFace Studio</span>
    <span class="pill ok">100% Prompt-Only · 0 API Key</span>
  </div>
  <div class="badges">
    <span class="pill warn" id="b-gpu">GPU Worker: Belum Terhubung (Mode Browser)</span>
    <span class="pill ok" id="b-fps">FPS: --</span>
    <button class="small-btn" onclick="openGpuModal()">⚡ Pasang GPU (RTX / Colab T4)</button>
    <button class="small-btn" onclick="openPopout()">Pop-out OBS</button>
    <button class="small-btn" onclick="takeSnapshot()">Snapshot</button>
    <button class="small-btn" id="btn-theme" onclick="toggleTheme()">Dark</button>
  </div>
</header>

<main>
  <section class="dual-stage">
    <div class="video-card">
      <video id="raw-video" class="mirror" autoplay playsinline muted></video>
      <canvas id="demo-canvas" style="display:none"></canvas>
      <span class="overlay-tag" id="tag-cam">Original · Webcam</span>
      <div class="start-overlay" id="start-overlay">
        <button class="start-btn" onclick="startCamera()">▶ Mulai Kamera</button>
        <button class="demo-btn" onclick="startDemoMode()">Mode Demo Tanpa Kamera</button>
        <span style="font-size:12px;color:#cbd5e1;max-width:360px">
          Hanya ketik prompt untuk mengubah wajah, rambut, baju, dan seluruh badan 100% secara live via GPU Worker (RTX 3060 Ti / Colab T4) di Railway.
        </span>
      </div>
    </div>

    <div class="video-card" id="card-ai">
      <canvas id="out-canvas" width="768" height="768"></canvas>
      <button class="expand-btn" onclick="toggleFullscreen()" title="Expand video">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
          <polyline points="15 3 21 3 21 9"></polyline>
          <polyline points="9 21 3 21 3 15"></polyline>
          <line x1="21" y1="3" x2="14" y2="10"></line>
          <line x1="3" y1="21" x2="10" y2="14"></line>
        </svg>
      </button>
      <span class="overlay-watermark" id="wm-badge">RAILWAY · 0 API KEY</span>
    </div>
  </section>

  <section class="prompt-wrap">
    <textarea id="prompt-input" placeholder="Ketik prompt apa saja (Indonesia / English), misal: 'ubah seluruh badan jadi wanita muda rambut panjang pirang gaun merah', 'ubah jadi robot cyberpunk kota neon'..."></textarea>
    <div class="prompt-actions">
      <div class="status-hint" id="status-hint">Siap — ketik prompt lalu tekan Enter / →</div>
      <button class="send-btn" onclick="submitPrompt()" title="Kirim prompt">→</button>
    </div>
  </section>

  <section class="presets-row">
    <button class="chip-btn" onclick="runPreset('ubah seluruh badan jadi wanita indonesia rambut panjang hitam kaos putih')">👩 Wanita Rambut Panjang</button>
    <button class="chip-btn" onclick="runPreset('ubah seluruh badan jadi wanita korea rambut bergelombang baju putih studio')">✨ Wanita Korea Studio</button>
    <button class="chip-btn" onclick="runPreset('ubah seluruh badan jadi wanita rambut panjang pirang gaun merah')">💃 Rambut Pirang + Gaun Merah</button>
    <button class="chip-btn" onclick="runPreset('ubah seluruh badan jadi robot cyberpunk di kota neon')">🤖 Robot Cyberpunk</button>
    <button class="chip-btn" onclick="runPreset('ubah seluruh badan jadi karakter anime ksatria baja')">⚔️ Anime Ksatria Baja</button>
    <button class="chip-btn" onclick="runPreset('ubah jadi pria tua jas hitam dasi')">🤵 Jas Hitam Pria</button>
    <button class="chip-btn" onclick="runPreset('reset')">↺ Reset Normal</button>
  </section>

  <section class="mini-bar">
    <select id="cam-select" onchange="if(this.value) startCamera(this.value)"><option value="">Default Webcam</option></select>
    <select id="sel-strength" onchange="sendStrength(this.value)">
      <option value="0">Kekuatan: Ringan (Lock Wajah)</option>
      <option value="1" selected>Kekuatan: Seimbang (Natural)</option>
      <option value="2">Kekuatan: Kuat (Rambut+Badan Penuh)</option>
      <option value="3">Kekuatan: Maksimal (100% Transform)</option>
    </select>
    <button class="small-btn" onclick="sendReseed()">🎲 Ganti Wajah (Seed)</button>
    <button class="small-btn active" id="btn-mirror" onclick="toggleMirror()">Mirror: ON</button>
  </section>
</main>

<dialog id="gpu-modal">
  <h3 style="margin-top:0">Hubungkan NVIDIA GPU Worker ke Railway (0 API Key)</h3>
  <p style="font-size:13px;color:var(--muted)">
    Railway hanya punya CPU. Untuk <b>100% prompt → ubah seluruh badan/rambut/baju</b> real-time, jalankan worker ini di GPU NVIDIA gratis (Colab/Kaggle T4 via GitHub) atau RTX 3060 Ti lokal (otomatis terhubung keluar via WSS ke halaman ini):
  </p>
  <p style="font-size:13px;font-weight:700;margin-bottom:6px">Opsi 1 — Free Cloud GPU via GitHub + Google Colab (1-Klik T4 GPU):</p>
  <div style="display:flex;flex-wrap:wrap;gap:8px;margin-bottom:10px">
    <a href="https://colab.research.google.com/github/nadiasalsabilla79-dotcom/liveface-gpu-worker/blob/main/colab_gpu_worker.ipynb" target="_blank" rel="noopener" style="display:inline-flex;align-items:center;gap:6px;padding:8px 14px;border-radius:8px;background:#f9ab00;color:#111;font-weight:700;font-size:12.5px;text-decoration:none">▶ Buka di Google Colab (T4 Gratis)</a>
    <a href="/api/colab.ipynb" download="liveface_colab_gpu.ipynb" style="display:inline-flex;align-items:center;gap:6px;padding:8px 14px;border-radius:8px;border:1px solid var(--border);background:var(--surface);color:var(--text);font-weight:700;font-size:12.5px;text-decoration:none">⬇ Download Notebook (.ipynb)</a>
  </div>
  <p style="font-size:13px;font-weight:700;margin-bottom:6px">Opsi 2 — Google Colab / Kaggle T4 (Copy &amp; Paste 1 Cell):</p>
  <pre id="colab-cmd">!curl -sL https://HOST_PLACEHOLDER/api/cloud-gpu-worker.py -o worker.py &amp;&amp; python -u worker.py</pre>
  <p style="font-size:13px;font-weight:700;margin-bottom:6px">Opsi 3 — RTX 3060 Ti Lokal TensorRT (~43ms/frame, PowerShell):</p>
  <pre id="local-cmd">E:\StreamDiffusion\venv\Scripts\python.exe -u E:\StreamDiffusion\railway_gpu_worker.py --ws wss://HOST_PLACEHOLDER/ws/worker</pre>
  <div style="display:flex;justify-content:flex-end;gap:8px;margin-top:14px">
    <button class="small-btn" onclick="document.getElementById('gpu-modal').close()">Tutup</button>
  </div>
</dialog>

<script type="module">
const rawVideo = document.getElementById("raw-video");
const demoCanvas = document.getElementById("demo-canvas");
const outCanvas = document.getElementById("out-canvas");
const outCtx = outCanvas.getContext("2d");
const sendCanvas = document.createElement("canvas");
sendCanvas.width = 384;
sendCanvas.height = 384;
const sendCtx = sendCanvas.getContext("2d");
const roomName = new URLSearchParams(location.search).get("room") || "default";

const state = {
  running: false,
  demoMode: false,
  mirror: true,
  gpuConnected: false,
  gpuName: "",
  gpuFps: 0,
  gpuInferMs: 0,
  fallbackStyle: "natural",
  resetActive: false,
  inFlight: 0,
  lastGpuFrameAt: 0,
};

let mediaStream = null;
let ws = null;
let lastRenderedFps = 0;
let lastTs = performance.now();
let frameCount = 0;
let lastSendMs = 0;

function connectRelayWS() {
  const scheme = location.protocol === "https:" ? "wss:" : "ws:";
  const url = \`\${scheme}//\${location.host}/ws/client?room=\${encodeURIComponent(roomName)}\`;
  ws = new WebSocket(url);
  ws.binaryType = "arraybuffer";
  ws.onopen = () => {
    state.inFlight = 0;
    const strengthEl = document.getElementById("sel-strength");
    if (strengthEl) {
      ws.send(JSON.stringify({ type: "strength", index: parseInt(strengthEl.value || "1", 10) }));
    }
  };
  ws.onmessage = async (ev) => {
    if (typeof ev.data === "string") {
      try {
        const msg = JSON.parse(ev.data);
        if (msg.type === "gpu_status") {
          const prev = state.gpuConnected;
          state.gpuConnected = !!msg.connected;
          state.gpuName = msg.gpu || "";
          state.gpuFps = msg.fps || 0;
          state.gpuInferMs = msg.inferMs || 0;
          if (!prev && state.gpuConnected) {
            state.inFlight = 0;
          } else if (!state.gpuConnected) {
            state.lastGpuFrameAt = 0;
            state.inFlight = 0;
          }
          updateGpuBadge();
        }
      } catch {}
      return;
    }
    // Binary JPEG frame back from NVIDIA GPU Worker
    state.inFlight = Math.max(0, state.inFlight - 1);
    state.lastGpuFrameAt = performance.now();
    try {
      const blob = new Blob([ev.data], { type: "image/jpeg" });
      const bmp = await createImageBitmap(blob);
      outCtx.drawImage(bmp, 0, 0, outCanvas.width, outCanvas.height);
      bmp.close();
      frameCount++;
      const now = performance.now();
      const dt = now - lastTs;
      if (dt > 0) lastRenderedFps = lastRenderedFps ? (lastRenderedFps * 0.85 + (1000 / dt) * 0.15) : (1000 / dt);
      lastTs = now;
      if (frameCount % 6 === 0) {
        document.getElementById("b-fps").textContent = \`FPS: \${(state.gpuFps || lastRenderedFps).toFixed(1)}\`;
      }
    } catch {}
  };
  ws.onclose = () => {
    state.gpuConnected = false;
    state.inFlight = 0;
    state.lastGpuFrameAt = 0;
    updateGpuBadge();
    setTimeout(connectRelayWS, 1500);
  };
}

function updateGpuBadge() {
  const el = document.getElementById("b-gpu");
  const wm = document.getElementById("wm-badge");
  if (state.gpuConnected) {
    el.textContent = \`GPU Aktif: \${state.gpuName || "NVIDIA GPU"}\${state.gpuInferMs ? " · " + state.gpuInferMs + "ms" : ""}\`;
    el.className = "pill ok";
    wm.textContent = \`RAILWAY + \${(state.gpuName || "NVIDIA GPU").slice(0, 22)}\`;
  } else {
    el.textContent = "GPU Worker: Belum Terhubung (Mode Filter Browser)";
    el.className = "pill warn";
    wm.textContent = "RAILWAY · 0 API KEY";
  }
}

function drawSyntheticDemoFrame(ctx, w, h, tSec) {
  const g = ctx.createLinearGradient(0, 0, w, h);
  g.addColorStop(0, "#1f2937");
  g.addColorStop(1, "#0f172a");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
  const cx = w * 0.5 + Math.sin(tSec * 1.4) * 26;
  const cy = h * 0.44 + Math.cos(tSec * 1.1) * 10;
  ctx.fillStyle = "#111827";
  ctx.beginPath(); ctx.ellipse(cx, h * 0.90, w * 0.25, h * 0.26, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = "#e7b99a";
  ctx.beginPath(); ctx.ellipse(cx, cy, 84, 108, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = "#1a1824";
  ctx.beginPath(); ctx.ellipse(cx, cy - 38, 88, 78, 0, Math.PI, Math.PI * 2); ctx.fill();
  ctx.fillStyle = "#1f2937";
  ctx.beginPath(); ctx.arc(cx - 28, cy - 10, 7, 0, Math.PI * 2); ctx.arc(cx + 28, cy - 10, 7, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = "#9c4a4a"; ctx.lineWidth = 4;
  ctx.beginPath(); ctx.arc(cx, cy + 25, 22, 0.15 * Math.PI, 0.85 * Math.PI); ctx.stroke();
}

function drawCenterCrop(ctx, src, dstSize, mirror) {
  const sw = src.videoWidth || src.width || dstSize;
  const sh = src.videoHeight || src.height || dstSize;
  const side = Math.max(1, Math.min(sw, sh));
  const sx = (sw - side) * 0.5;
  const sy = (sh - side) * 0.5;
  ctx.save();
  if (mirror) {
    ctx.translate(dstSize, 0);
    ctx.scale(-1, 1);
  }
  ctx.drawImage(src, sx, sy, side, side, 0, 0, dstSize, dstSize);
  ctx.restore();
}

function loop(nowMs) {
  if (!state.running) return;
  requestAnimationFrame(loop);

  let src = rawVideo;
  if (state.demoMode) {
    if (demoCanvas.width !== 512) { demoCanvas.width = 512; demoCanvas.height = 512; }
    drawSyntheticDemoFrame(demoCanvas.getContext("2d"), 512, 512, nowMs * 0.001);
    src = demoCanvas;
  } else if (rawVideo.readyState < 2) {
    return;
  }

  // Watchdog: reset inFlight if worker restarted or dropped a stale frame
  if (state.inFlight >= 2 && (nowMs - lastSendMs) > 400) {
    state.inFlight = 0;
  }

  // Send source frame to connected GPU worker via Railway WSS (with backpressure)
  if (state.gpuConnected && ws && ws.readyState === WebSocket.OPEN && state.inFlight < 2 && (nowMs - lastSendMs) >= 28) {
    lastSendMs = nowMs;
    drawCenterCrop(sendCtx, src, 384, state.mirror && !state.demoMode);
    state.inFlight++;
    sendCanvas.toBlob(async (blob) => {
      try {
        if (blob && ws && ws.readyState === WebSocket.OPEN) {
          ws.send(await blob.arrayBuffer());
        } else {
          state.inFlight = Math.max(0, state.inFlight - 1);
        }
      } catch {
        state.inFlight = Math.max(0, state.inFlight - 1);
      }
    }, "image/jpeg", 0.80);
  } else if (!state.gpuConnected || (nowMs - state.lastGpuFrameAt) > 1500) {
    // Fallback local preview when GPU worker isn't attached yet
    outCtx.save();
    if (state.resetActive) outCtx.filter = "none";
    else if (state.fallbackStyle === "cyberpunk") outCtx.filter = "contrast(1.22) saturate(1.55) hue-rotate(-14deg)";
    else if (state.fallbackStyle === "anime") outCtx.filter = "contrast(1.25) saturate(1.65)";
    else if (state.fallbackStyle === "noir") outCtx.filter = "grayscale(1) contrast(1.3)";
    else if (state.fallbackStyle === "golden") outCtx.filter = "sepia(0.35) saturate(1.35) contrast(1.08)";
    else if (state.fallbackStyle === "thermal") outCtx.filter = "hue-rotate(150deg) saturate(2.1) contrast(1.35)";
    else if (state.fallbackStyle === "sketch") outCtx.filter = "grayscale(1) contrast(2.0) brightness(1.15)";
    else if (state.fallbackStyle === "hologram") outCtx.filter = "hue-rotate(180deg) saturate(1.4) contrast(1.15)";
    else outCtx.filter = "none";
    drawCenterCrop(outCtx, src, outCanvas.width, state.mirror && !state.demoMode);
    outCtx.restore();
    frameCount++;
    const dt = nowMs - lastTs;
    if (dt > 0) lastRenderedFps = lastRenderedFps ? (lastRenderedFps * 0.9 + (1000 / dt) * 0.1) : (1000 / dt);
    lastTs = nowMs;
    if (frameCount % 15 === 0) document.getElementById("b-fps").textContent = \`FPS: \${lastRenderedFps.toFixed(1)}\`;
  }
}

window.startCamera = async function(deviceId = "") {
  try {
    if (mediaStream) mediaStream.getTracks().forEach(t => t.stop());
    mediaStream = await navigator.mediaDevices.getUserMedia({
      video: deviceId ? { deviceId: { exact: deviceId }, width: { ideal: 1280 }, height: { ideal: 720 } } : { width: { ideal: 1280 }, height: { ideal: 720 } },
      audio: false,
    });
    rawVideo.srcObject = mediaStream;
    rawVideo.style.display = "block";
    demoCanvas.style.display = "none";
    await rawVideo.play();
    state.demoMode = false;
    document.getElementById("start-overlay").classList.add("hidden");
    document.getElementById("tag-cam").textContent = "Original · " + (mediaStream.getVideoTracks()[0]?.label || "Webcam");
    try {
      const cams = (await navigator.mediaDevices.enumerateDevices()).filter(d => d.kind === "videoinput");
      const sel = document.getElementById("cam-select");
      sel.innerHTML = "";
      cams.forEach((c, i) => {
        const o = document.createElement("option");
        o.value = c.deviceId;
        o.textContent = c.label || \`Webcam #\${i + 1}\`;
        sel.appendChild(o);
      });
    } catch {}
    if (!state.running) { state.running = true; requestAnimationFrame(loop); }
  } catch (e) {
    document.getElementById("status-hint").textContent = "Kamera diblokir/sibuk: " + e.message;
  }
};

window.startDemoMode = function() {
  state.demoMode = true;
  rawVideo.style.display = "none";
  demoCanvas.style.display = "block";
  document.getElementById("start-overlay").classList.add("hidden");
  document.getElementById("tag-cam").textContent = "Original · Mode Demo";
  if (!state.running) { state.running = true; requestAnimationFrame(loop); }
};

window.submitPrompt = async function() {
  const prompt = document.getElementById("prompt-input").value.trim();
  if (!prompt) return;
  const res = await fetch("/api/parse-prompt", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ prompt }),
  });
  const cfg = await res.json();
  state.fallbackStyle = cfg.style;
  state.resetActive = !!cfg.reset;
  document.getElementById("status-hint").textContent = cfg.summary;
  if (ws && ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify({
      type: "prompt",
      prompt: cfg.clipPrompt,
      negative_prompt: cfg.negativePrompt,
      reset: !!cfg.reset,
    }));
  }
};

window.runPreset = function(txt) {
  document.getElementById("prompt-input").value = txt;
  window.submitPrompt();
};

window.sendStrength = function(idx) {
  if (ws && ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify({ type: "strength", index: parseInt(idx, 10) }));
  }
};

window.sendReseed = function() {
  if (ws && ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify({ type: "reseed", seed: Date.now() % 100000 }));
  }
};

window.toggleMirror = function() {
  state.mirror = !state.mirror;
  rawVideo.classList.toggle("mirror", state.mirror);
  const b = document.getElementById("btn-mirror");
  b.textContent = "Mirror: " + (state.mirror ? "ON" : "OFF");
  b.classList.toggle("active", state.mirror);
};

window.toggleTheme = function() {
  document.body.classList.toggle("dark");
  document.getElementById("btn-theme").textContent = document.body.classList.contains("dark") ? "Light" : "Dark";
};

window.toggleFullscreen = function() {
  const el = document.getElementById("card-ai");
  if (!document.fullscreenElement) el.requestFullscreen?.();
  else document.exitFullscreen?.();
};

window.takeSnapshot = function() {
  const a = document.createElement("a");
  a.href = outCanvas.toDataURL("image/png");
  a.download = "liveface-gpu-" + Date.now() + ".png";
  a.click();
};

window.openPopout = function() {
  const stream = outCanvas.captureStream(60);
  const win = window.open("", "LiveFaceOBSOutput", "width=768,height=768,menubar=no,toolbar=no,location=no,status=no");
  if (!win) { alert("Izinkan popup di browser untuk membuka output OBS."); return; }
  win.document.write('<!DOCTYPE html><html><head><title>LiveFace OBS Clean Output</title><style>html,body{margin:0;background:#000;overflow:hidden;width:100%;height:100%}video{width:100%;height:100%;object-fit:cover}</style></head><body><video id="v" autoplay playsinline muted></video></body></html>');
  win.document.close();
  const v = win.document.getElementById("v");
  v.srcObject = stream;
  v.play();
};

window.openGpuModal = function() {
  document.getElementById("colab-cmd").textContent = \`!curl -sL \${location.origin}/api/cloud-gpu-worker.py -o worker.py && python -u worker.py\`;
  document.getElementById("local-cmd").textContent = \`E:\\\\StreamDiffusion\\\\venv\\\\Scripts\\\\python.exe -u E:\\\\StreamDiffusion\\\\railway_gpu_worker.py --ws \${location.protocol === "https:" ? "wss" : "ws"}://\${location.host}/ws/worker?room=\${encodeURIComponent(roomName)}\`;
  document.getElementById("gpu-modal").showModal();
};

document.getElementById("prompt-input").addEventListener("keydown", (e) => {
  if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); window.submitPrompt(); }
});

connectRelayWS();
</script>
</body>
</html>`;

const port = Number(Bun.env.PORT ?? 3000);

Bun.serve<WSData>({
  port,
  hostname: "0.0.0.0",
  async fetch(req: Request, server: any): Promise<Response | undefined> {
    const url = new URL(req.url);

    if (url.pathname === "/ws/worker" || url.pathname === "/ws/client") {
      const role = url.pathname === "/ws/worker" ? "worker" : "client";
      const room = url.searchParams.get("room") || "default";
      const gpuName = url.searchParams.get("gpu") || "NVIDIA GPU";
      if (server && typeof server.upgrade === "function") {
        const ok = server.upgrade(req, { data: { role, room, gpuName } });
        if (ok) return undefined;
      }
      return new Response("WebSocket upgrade failed", { status: 400 });
    }

    if (url.pathname === "/health") {
      const r = getRoom("default");
      return Response.json({
        ok: true,
        service: "liveface-studio-railway",
        runtime: "bun",
        apiKeyRequired: false,
        gpuConnected: r.worker !== null,
        gpuName: r.gpuName,
        timestamp: new Date().toISOString(),
      });
    }

    if (url.pathname === "/api/gpu-status") {
      const room = url.searchParams.get("room") || "default";
      const r = getRoom(room);
      return Response.json({
        connected: r.worker !== null,
        gpu: r.gpuName,
        fps: r.gpuFps,
        inferMs: r.inferMs,
        clients: r.clients.size,
      });
    }

    if (url.pathname === "/api/cloud-gpu-worker.py") {
      const host = req.headers.get("host") || "liveface-studio-production.up.railway.app";
      const proto = req.headers.get("x-forwarded-proto") || "https";
      return new Response(buildCloudWorkerScript(host, proto), {
        headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-cache" },
      });
    }

    if (url.pathname === "/api/colab.ipynb") {
      const host = req.headers.get("host") || "liveface-studio-production.up.railway.app";
      const proto = req.headers.get("x-forwarded-proto") || "https";
      return new Response(buildColabNotebook(host, proto), {
        headers: {
          "Content-Type": "application/x-ipynb+json; charset=utf-8",
          "Content-Disposition": 'attachment; filename="liveface_colab_gpu.ipynb"',
          "Cache-Control": "no-cache",
        },
      });
    }

    if (url.pathname === "/api/parse-prompt" && req.method === "POST") {
      try {
        const body = (await req.json()) as { prompt?: string };
        return Response.json(parsePrompt(String(body?.prompt ?? "")));
      } catch {
        return Response.json({ error: "Invalid JSON body" }, { status: 400 });
      }
    }

    if (url.pathname === "/" || url.pathname === "/index.html") {
      return new Response(HTML_PAGE, {
        headers: {
          "Content-Type": "text/html; charset=utf-8",
          "Cache-Control": "no-cache",
          "Permissions-Policy": "camera=(self), microphone=(self)",
        },
      });
    }

    return new Response("Not Found", { status: 404 });
  },
  websocket: {
    open(ws: any) {
      const data = ws.data as WSData;
      const r = getRoom(data.room);
      if (data.role === "worker") {
        r.worker = ws;
        r.gpuName = (data.gpuName || "NVIDIA GPU").replace(/_/g, " ");
        if (r.lastStrength !== null) {
          try { ws.send(JSON.stringify({ type: "strength", index: r.lastStrength })); } catch {}
        }
        if (r.lastSeed !== null) {
          try { ws.send(JSON.stringify({ type: "reseed", seed: r.lastSeed })); } catch {}
        }
        if (r.lastPrompt) {
          try { ws.send(JSON.stringify({ type: "prompt", ...r.lastPrompt })); } catch {}
        }
        broadcastStatus(data.room);
      } else {
        r.clients.add(ws);
        try {
          ws.send(JSON.stringify({
            type: "gpu_status",
            connected: r.worker !== null,
            gpu: r.gpuName,
            fps: r.gpuFps,
            inferMs: r.inferMs,
            room: data.room,
          }));
        } catch {}
      }
    },
    message(ws: any, message: string | ArrayBuffer | Uint8Array) {
      const data = ws.data as WSData;
      const r = getRoom(data.room);
      if (data.role === "client") {
        if (typeof message === "string") {
          try {
            const parsed = JSON.parse(message);
            if (parsed.type === "prompt") {
              r.lastPrompt = {
                prompt: String(parsed.prompt ?? ""),
                negative_prompt: String(parsed.negative_prompt ?? ""),
                reset: !!parsed.reset,
              };
            } else if (parsed.type === "strength") {
              r.lastStrength = Number(parsed.index ?? 1);
            } else if (parsed.type === "reseed") {
              r.lastSeed = Number(parsed.seed ?? 42);
            }
          } catch {}
        }
        if (r.worker) {
          try { r.worker.send(message); } catch {}
        }
      } else {
        // Worker -> Clients
        if (typeof message === "string") {
          try {
            const parsed = JSON.parse(message);
            if (parsed.type === "stats") {
              r.gpuName = parsed.gpu || r.gpuName;
              r.gpuFps = Number(parsed.fps || 0);
              r.inferMs = Number(parsed.inferMs || 0);
              broadcastStatus(data.room);
              return;
            }
          } catch {}
        }
        for (const c of r.clients) {
          try { c.send(message); } catch { r.clients.delete(c); }
        }
      }
    },
    close(ws: any) {
      const data = ws.data as WSData;
      const r = getRoom(data.room);
      if (data.role === "worker") {
        if (r.worker === ws) {
          r.worker = null;
          r.gpuName = "";
          r.gpuFps = 0;
          r.inferMs = 0;
          broadcastStatus(data.room);
        }
      } else {
        r.clients.delete(ws);
      }
    },
  },
});

console.log(`[LiveFace Studio] Listening on http://0.0.0.0:${port} (Railway + GPU Relay, 0 API Key)`);
