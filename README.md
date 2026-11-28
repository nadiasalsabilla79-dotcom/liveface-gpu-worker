# LiveFace Studio — 100% Prompt-Only Full Body Transform (Railway + Free NVIDIA GPU)

[![Open In Colab](https://colab.research.google.com/assets/colab-badge.svg)](https://colab.research.google.com/github/nadiasalsabilla79-dotcom/liveface-gpu-worker/blob/main/colab_gpu_worker.ipynb)

Live Studio URL (Railway HTTPS Relay, 0 API Key):
**https://liveface-studio-production.up.railway.app**

## Cara Kerja Arsitektur

- **Railway (`index.ts`, Bun HTTP + WebSocket Relay):** melayani UI webcam HTTPS + penerjemah prompt Indonesia/Inggris -> CLIP + relay frame JPEG & perintah antar browser dan NVIDIA GPU worker tanpa API key dan tanpa ngrok.
- **Free Cloud GPU Worker (Google Colab T4 / Kaggle T4):** menjalankan `StreamDiffusion` (`Realistic Vision V5.1 + LCM-LoRA + TAESD`) di GPU NVIDIA cloud gratis dan terhubung outbound ke `wss://liveface-studio-production.up.railway.app/ws/worker`.
- **Local RTX TensorRT Worker (`E:\StreamDiffusion\railway_gpu_worker.py`):** memakai TensorRT FP16 engine lokal untuk inference latensi rendah (~43ms).

## Menjalankan Cloud GPU T4 Gratis (1 Cell Colab / Kaggle)

1. Klik tombol **Open in Colab** di atas (atau import [`colab_gpu_worker.ipynb`](./colab_gpu_worker.ipynb) di Kaggle).
2. Pilih **Runtime → Change runtime type → T4 GPU**.
3. Jalankan cell tunggal:

```python
!nvidia-smi
!curl -sL https://liveface-studio-production.up.railway.app/api/cloud-gpu-worker.py -o worker.py && python -u worker.py
```

4. Setelah muncul `[CONNECTED] Railway GPU Bridge ACTIVE`, buka **https://liveface-studio-production.up.railway.app**, aktifkan kamera/mode demo, lalu ketik prompt penuh (contoh: `ubah seluruh badan jadi wanita rambut panjang pirang gaun merah`).
