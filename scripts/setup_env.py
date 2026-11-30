"""Create local-only secrets without committing reusable credentials."""
from pathlib import Path
import os
import secrets

root = Path(__file__).resolve().parents[1]
target = root / '.env'
exists = target.exists()
content = target.read_text() if exists else (root / '.env.example').read_text()
updated = content
for key in ('VISORA_SECRET_KEY', 'VISORA_WORKER_TOKEN', 'POSTGRES_PASSWORD', 'FIXTURE_ADMIN_TOKEN'):
    updated = updated.replace(f'{key}=generate-me', f'{key}={secrets.token_urlsafe(48)}')
if exists and content == updated:
    print('.env already configured; keeping its values')
else:
    flags = os.O_WRONLY | os.O_CREAT | os.O_TRUNC
    if not exists:
        flags |= os.O_EXCL
    with os.fdopen(os.open(target, flags, 0o600), 'w') as output:
        output.write(updated)
    target.chmod(0o600)
    print('Configured .env with random local secrets (mode 0600)')
