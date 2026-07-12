# models/

Local foundation-model checkpoints live here (gitignored).

Download the Avixr-0.6B weights for offline use:

```bash
python scripts/download_model.py    # -> models/Avixr-0.6B
```

Then point `model.path` in `config.yaml` at `models/Avixr-0.6B`.
