"""Train the small vision-language-action model that runs in Physical AI 101.

  python training/train.py <demo folder> <output.onnx> [--minutes 20] [--init checkpoint.pt]

Input: two 96x96 pictures, a short sentence (word ids) and 6 joint angles.
Output: the next 16 joint targets (1.6 seconds at 10 a second) and where the model looked.
"""
import argparse, glob, json, math, os, random, struct, time
import numpy as np, torch, torch.nn as nn, torch.nn.functional as F

COLORS, SIZE, H, L = ["red", "blue", "green"], 96, 16, 12
LIFT = ["pick up the {c} {n}", "pick the {c} {n} up", "lift the {c} {n}", "lift up the {c} {n}", "grab the {c} {n}", "raise the {c} {n}", "take the {c} {n}", "hold the {c} {n}", "pick up {c}", "lift {c}", "grab {c}", "get the {c} {n}"]
PLACE = ["{v} the {c} {n} {p} the {t}", "{v} {c} {p} the {t}", "pick up the {c} {n} and {v} it {p} the {t}", "{v} the {c} {n} {p} {t}", "{v} the {c} {p} the {t}"]
V, P_, T, N = ["put", "place", "move", "bring", "drop", "set"], ["in", "into", "on", "onto", "to", "inside"], ["circle", "ring", "target", "goal"], ["cube", "block", "one", "box"]
PRE, POST = ["", "", "", "please ", "can you ", "now ", "robot "], ["", "", "", " please", " now"]
WORDS = ["<pad>", "<unk>"] + sorted({w for s in LIFT + PLACE for w in s.split() if "{" not in w} | set(V + P_ + T + N + COLORS) | {w for s in PRE + POST for w in s.split()})
IDX = {w: i for i, w in enumerate(WORDS)}


def sentence(color, skill):
    s = random.choice(PLACE if skill else LIFT).format(c=COLORS[color], n=random.choice(N), v=random.choice(V), p=random.choice(P_), t=random.choice(T))
    ids = [IDX[w] for w in (random.choice(PRE) + s + random.choice(POST)).split()]
    keep = {IDX[c] for c in COLORS} | {IDX[w] for w in T}
    if random.random() < 0.2:  # an unknown filler word should not break it
        ids = [1 if i not in keep and random.random() < 0.15 else i for i in ids]
    return (ids[:L] + [0] * L)[:L]


class Block(nn.Module):
    def __init__(s, d, heads):
        super().__init__(); s.h = heads; s.n1, s.n2 = nn.LayerNorm(d), nn.LayerNorm(d); s.q, s.kv, s.o = nn.Linear(d, d), nn.Linear(d, 2 * d), nn.Linear(d, d); s.f = nn.Sequential(nn.Linear(d, 3 * d), nn.GELU(), nn.Linear(3 * d, d))

    def forward(s, x, mask=None, want=False):
        b, n, d = x.shape; y = s.n1(x); q = s.q(y).view(b, n, s.h, d // s.h).transpose(1, 2); k, v = s.kv(y).view(b, n, 2, s.h, d // s.h).permute(2, 0, 3, 1, 4)
        a = None
        if want:
            a = q @ k.transpose(-1, -2) / math.sqrt(d // s.h)
            if mask is not None: a = a.masked_fill(~mask, -1e4)
            a = a.softmax(-1); z = a @ v
        else: z = F.scaled_dot_product_attention(q, k, v, attn_mask=mask)
        x = x + s.o(z.transpose(1, 2).reshape(b, n, d)); return x + s.f(s.n2(x)), a


class Eye(nn.Module):
    """96x96 picture -> 12x12 patches of features. The sentence tunes the features, so a word like "red" changes what stands out."""
    def __init__(s, d):
        super().__init__(); c = lambda i, o, st, k=3: nn.Sequential(nn.Conv2d(i, o, k, st, k // 2), nn.GroupNorm(8, o), nn.SiLU())
        s.a = nn.Sequential(c(3, 48, 2, 5), c(48, 64, 1)); s.b = nn.Sequential(c(64, 96, 2), c(96, 96, 1)); s.c = nn.Sequential(c(96, 160, 2), c(160, 160, 1)); s.o = nn.Conv2d(160, d, 1)
        s.f = nn.ModuleList([nn.Linear(d, 2 * k) for k in (64, 96, 160)])
        for f in s.f: nn.init.zeros_(f.weight); nn.init.zeros_(f.bias)

    def forward(s, x, told):
        for net, f in zip((s.a, s.b, s.c), s.f): k, m = f(told)[..., None, None].chunk(2, 1); x = net(x); x = x * (1 + k) + m
        return s.o(x).flatten(2).transpose(1, 2)


class TinyVLA(nn.Module):
    def __init__(s, words, d=192, layers=4, heads=6):
        super().__init__(); s.eyes = nn.ModuleList([Eye(d), Eye(d)]); s.word = nn.Embedding(words, d); s.wpos = nn.Parameter(torch.randn(1, L, d) * 0.02)
        s.read = nn.Sequential(nn.Linear(d, d), nn.SiLU(), nn.Linear(d, d)); s.point = nn.ModuleList([nn.Linear(d, d) for _ in range(2)]); s.spot = nn.ModuleList([nn.Sequential(nn.Linear(d + 3, d), nn.SiLU(), nn.Linear(d, d)) for _ in range(2)])
        s.ipos = nn.Parameter(torch.randn(1, 288, d) * 0.02); s.state = nn.Sequential(nn.Linear(6, d), nn.GELU(), nn.Linear(d, d)); s.query = nn.Parameter(torch.randn(1, H, d) * 0.02)
        s.blocks = nn.ModuleList([Block(d, heads) for _ in range(layers)]); s.norm = nn.LayerNorm(d); s.out = nn.Linear(d, 6)
        g = torch.linspace(-1, 1, 12); s.register_buffer("xy", torch.stack([g.repeat(12), g.repeat_interleave(12)], 1), persistent=False)
        s.register_buffer("mean", torch.zeros(6)); s.register_buffer("std", torch.ones(6)); s.register_buffer("dstd", torch.ones(6))

    def forward(s, images, words, joints, want=False):  # images: b,2,3,96,96 in 0..1
        b = images.shape[0]; im = images * 2 - 1.6; w = s.word(words); on = (words > 0).float()[..., None]; told = s.read((w * on).sum(1) / on.sum(1).clamp(min=1) * 3)
        seen, spots, heat = [], [], []
        for i in range(2):  # point at the thing the sentence names, then pass on where it is and what it looks like
            f = s.eyes[i](im[:, i], told); q = s.point[i](told); a = (f @ q[..., None])[..., 0] / math.sqrt(f.shape[-1]); p = a.softmax(-1)
            spots.append(s.spot[i](torch.cat([(p[..., None] * f).sum(1), p @ s.xy, a.amax(1, keepdim=True)], 1))); seen.append(f); heat.append(a)
        x = torch.cat([s.query.expand(b, -1, -1), s.state((joints - s.mean) / s.std)[:, None], torch.stack(spots, 1), w + s.wpos, torch.cat(seen, 1) + s.ipos], 1)
        ok = torch.cat([torch.ones(b, H + 3, dtype=torch.bool, device=x.device), words > 0, torch.ones(b, 288, dtype=torch.bool, device=x.device)], 1)[:, None, None]
        for bl in s.blocks: x, _ = bl(x, ok)
        act = joints[:, None] + s.out(s.norm(x[:, :H])) * s.dstd
        if want: p = torch.cat([a.softmax(-1) for a in heat], 1); return act, p / p.amax(1, keepdim=True)
        return act, torch.stack(heat, 1)


REF = torch.tensor([[0xE5, 0x48, 0x4D], [0x2F, 0x6F, 0xED], [0x2F, 0x9E, 0x63]]) / 255
def cubes(im):  # which pixels belong to the red, blue and green cube
    r, g, b = im.unbind(2); return torch.stack([(r > 1.5 * g) & (r > 1.5 * b), (b > 1.5 * r) & (b > 1.25 * g), (g > 1.5 * r) & (g > 1.2 * b)], 2)


def load(folders):
    M, files = [], []; ep = 0
    paths = sorted(p for f in folders for p in glob.glob(os.path.join(f, "*.bin"))); sizes = [struct.unpack("<I", open(p, "rb").read(4))[0] for p in paths]
    X = np.empty((sum(sizes), SIZE, SIZE * 2, 3), np.uint8); at = 0
    for p, n in zip(paths, sizes):
        with open(p, "rb") as f: f.seek(4); m = np.frombuffer(f.read(n * 64), "f4").reshape(n, 16).copy(); X[at:at + n] = np.frombuffer(f.read(), "u1").reshape(n, SIZE, SIZE * 2, 3)
        e = m[:, 15].astype(int); m[:, 15] = e + ep if len(files) == 0 or files[-1] == os.path.basename(p).split("-")[0] else e + ep
        M.append(m); at += n; files.append(os.path.basename(p).split("-")[0]); ep = int(m[:, 15].max()) + 1
    return X, np.concatenate(M)


def main():
    a = argparse.ArgumentParser(); a.add_argument("demos"); a.add_argument("out"); a.add_argument("--minutes", type=float, default=20); a.add_argument("--init"); a.add_argument("--lr", type=float, default=6e-4); a.add_argument("--batch", type=int, default=160); a = a.parse_args()
    torch.manual_seed(0); random.seed(0); dev = "cuda"; torch.backends.cuda.matmul.allow_tf32 = True
    X, M = load(a.demos.split(",")); n = len(M); ep = M[:, 15].astype(int); good = M[:, 12] > 0
    idx = np.arange(n)[:, None] + np.arange(1, H + 1)[None]; idx = np.minimum(idx, n - 1); last = np.searchsorted(ep, ep, side="right") - 1; past = idx > last[:, None]; idx = np.minimum(idx, last[:, None])
    act = M[:, 6:12][idx]; bad = np.cumsum(~good[idx], 1) > 0; w = (~bad).astype("f4"); use = np.where(good & (w[:, 0] > 0))[0]
    # the final hold is genuinely "stay still"; a chunk that runs past it simply repeats the last target
    d = act - M[:, None, :6]; model = TinyVLA(len(WORDS)).to(dev); model.mean.copy_(torch.tensor(M[:, :6].mean(0))); model.std.copy_(torch.tensor(M[:, :6].std(0))); model.dstd.copy_(torch.tensor(d[use].std((0, 1))))
    if a.init: model.load_state_dict(torch.load(a.init, map_location=dev))
    val = np.isin(ep, np.unique(ep)[::25]); tr, va = use[~val[use]], use[val[use]]; params = sum(p.numel() for p in model.parameters())
    print(f"{n} pictures, {len(np.unique(ep))} demonstrations, {params / 1e6:.2f}M parameters, {len(WORDS)} words", flush=True)
    Xt, Mt, At, Wt = torch.from_numpy(X), torch.tensor(M), torch.tensor(act), torch.tensor(w)
    ema = {k: v.clone() for k, v in model.state_dict().items()}; opt = torch.optim.AdamW(model.parameters(), a.lr, weight_decay=0.02, betas=(0.9, 0.95)); scaler = torch.amp.GradScaler()

    def batch(i, train):
        i = np.sort(i); im = Xt[torch.from_numpy(i)].to(dev, non_blocking=True).permute(0, 3, 1, 2).float() / 255; im = torch.stack([im[..., :SIZE], im[..., SIZE:]], 1); m = Mt[i].to(dev); q = m[:, :6].clone()
        if train:
            b = len(i); q += torch.randn_like(q) * 0.012; im = im * (1 + (torch.rand(b, 1, 3, 1, 1, device=dev) - 0.5) * 0.16) + (torch.rand(b, 1, 1, 1, 1, device=dev) - 0.5) * 0.1
            im = im.clamp(0, 1)
        color = M[i, 13].astype(int); masks = cubes(im)
        if train:  # repaint the cubes, so the only way to know which one is meant is to read the sentence
            order = np.argsort(np.random.rand(b, 3), 1); color = order[np.arange(b), color]; ref = REF.to(dev); to = ref[torch.from_numpy(order).to(dev)]; new = im
            for c in range(3): new = torch.where(masks[:, :, c:c + 1], im * (to[:, c] / ref[c])[:, None, :, None, None], new)
            im = new.clamp(0, 1)
        goal = masks[torch.arange(len(i), device=dev), :, torch.from_numpy(M[i, 13].astype(int)).to(dev)].float(); goal = F.avg_pool2d(goal, 8).flatten(2)
        words = torch.tensor([sentence(int(c), int(r[14])) for c, r in zip(color, M[i])], device=dev); return im, words, q, At[i].to(dev), Wt[i].to(dev), goal

    def pointing(heat, goal): n = goal.sum(-1); ok = n > 0.15; return (-(goal / n.clamp(min=1e-6)[..., None] * heat.float().log_softmax(-1)).sum(-1) * ok).sum() / ok.sum().clamp(min=1)
    def loss(pred, y, w): return ((F.smooth_l1_loss(pred / model.dstd, y / model.dstd, reduction="none", beta=0.1).mean(-1)) * w).sum() / w.sum().clamp(min=1)
    t0, step, total = time.time(), 0, a.minutes * 60; run = 0
    while (el := time.time() - t0) < total:
        f = el / total; lr = a.lr * min(1, step / 300) * (0.5 + 0.5 * math.cos(math.pi * f)) + 1e-6
        for g in opt.param_groups: g["lr"] = lr
        with torch.autocast("cuda", torch.float16): im, wd, q, y, w_, goal = batch(np.random.choice(tr, a.batch), True); pred, heat = model(im, wd, q); l = loss(pred.float(), y, w_); pt = pointing(heat, goal)
        opt.zero_grad(set_to_none=True); scaler.scale(l + 0.05 * pt).backward(); scaler.unscale_(opt); nn.utils.clip_grad_norm_(model.parameters(), 1.0); scaler.step(opt); scaler.update(); step += 1; run = run * 0.98 + l.item() * 0.02 if step > 1 else l.item()
        k = min(0.999, step / (step + 20))
        with torch.no_grad():
            for n_, v in model.state_dict().items(): ema[n_].lerp_(v, 1 - k) if v.is_floating_point() else ema[n_].copy_(v)
        if step % 500 == 0:
            keep = {k_: v.clone() for k_, v in model.state_dict().items()}; model.load_state_dict(ema); model.eval()
            vl, hit, seen = [], 0, 0
            with torch.no_grad():
                for j in range(0, len(va), 160): im, wd, q, y, w_, goal = batch(va[j:j + 160], False); pred, heat = model(im, wd, q); vl.append(loss(pred, y, w_).item()); g0 = goal[:, 0]; v = g0.sum(-1) > 0.15; hit += (g0.gather(1, heat[:, 0].argmax(1, keepdim=True))[:, 0] > 0)[v].sum().item(); seen += v.sum().item()
            vl = np.mean(vl)
            model.load_state_dict(keep); model.train(); print(f"{el / 60:5.1f} min  step {step}  train {run:.4f}  held-out {vl:.4f}  points at the right cube {100 * hit / max(seen, 1):.0f}%", flush=True)
    model.load_state_dict(ema); model.eval(); torch.save(model.state_dict(), a.out.replace(".onnx", ".pt")); export(model, a.out, {"pictures": n, "demonstrations": int(len(np.unique(ep))), "parameters": params, "minutes": a.minutes})


class Browser(nn.Module):
    """Takes the raw bytes the browser reads: RGBA, both pictures side by side."""
    def __init__(s, m): super().__init__(); s.m = m
    def forward(s, pixels, words, joints): im = pixels.view(1, SIZE, SIZE * 2, 4)[..., :3].permute(0, 3, 1, 2) / 255.0; return s.m(torch.stack([im[..., :SIZE], im[..., SIZE:]], 1), words, joints, True)


def export(model, out, info):
    m = Browser(model.cpu().float()).eval(); x = (torch.zeros(SIZE * SIZE * 8), torch.ones(1, L, dtype=torch.long), torch.zeros(1, 6))
    torch.onnx.export(m, x, out, input_names=["pixels", "words", "joints"], output_names=["actions", "looked"], opset_version=17, dynamo=False)
    json.dump({"words": WORDS, "length": L, "horizon": H, "hz": 10, "size": SIZE, **info}, open(out.replace(".onnx", ".json"), "w")); print("saved", out, round(os.path.getsize(out) / 1e6, 1), "MB")


if __name__ == "__main__": main()
