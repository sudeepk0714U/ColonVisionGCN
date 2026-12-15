# ColonXAI web workspace

Django serves a same-origin React application at [127.0.0.1:8000](http://127.0.0.1:8000/). Choose **Explore demo** to run the six bundled test examples without saving them. Choose **Create account** for private uploads, saved results and private conversations about each analysis. The account icon opens the recovery code and sign-out menu.

## Password recovery and PDF summaries

Store the recovery code shown after registration in a password manager. Existing users can open **Account → Recovery code** and confirm their current password to view it. On the sign-in page, select **Forgot password?**, enter your email and saved code, and choose a new password. The previous code and login sessions become invalid. Save the replacement code before signing in again. Recovery requires no email service. If both credentials are lost, seek administrator assistance with identity verification.

Open a result, including a saved study from History, and choose **PDF summary**. The browser generates a one-page PDF with image previews, available heatmap, class scores and interpretation limits. Account email and chat are omitted. The downloaded file is unencrypted and remains on the device after the study is deleted.

## Start this checkout

The installed checkout already has a virtual environment, local keys, migrated database and built frontend. From the repository root run the following when the server is stopped.

```sh
.venv/bin/python manage.py runserver 127.0.0.1:8000
```

## Set up a fresh checkout

Use Python 3.13 and Node 20.19 or newer. The trained checkpoint is excluded from Git. Place a trusted ViT-Small checkpoint at `notebooks/results/models/best_vit_small.pth` or set `VIT_WEIGHTS` to its absolute path. Keep the six example JPEGs under `dataset/` as listed in `studies/inference.py`.

```sh
python3 -m venv .venv
.venv/bin/python -m pip install -r requirements-web.txt
.venv/bin/python init_env.py
.venv/bin/python manage.py migrate
npm --prefix frontend ci
npm --prefix frontend run build
.venv/bin/python manage.py runserver 127.0.0.1:8000
```

For frontend development, keep Django running and run `npm --prefix frontend run dev` in a second terminal. Vite proxies `/api` to Django. Rebuild and restart Django to serve a new compiled frontend.

## Configure analysis chat

Configure Amazon Bedrock Guardrails as described below. Set `GEMINI_API_KEY` in the root `.env` and restart Django. The default `GEMINI_MODEL` is `gemini-3.1-flash-lite`. The server uses the [Gemini generateContent API](https://ai.google.dev/api/generate-content). Keep keys on the server. If both keys are set, Gemini takes priority. Clearing the Gemini key and restarting enables OpenAI if `OPENAI_API_KEY` is set. Provider errors never trigger automatic switching.

Sign in and open a result to see **Analysis chat**. The initial summary is local. Type a question or choose a suggestion, then press Enter to send. Shift+Enter adds a line break. The app saves successful exchanges encrypted with their study. Reopen it in History to resume. Deleting the study removes its chat.

The active provider receives the question, up to ten recent exchanges from that provider for this study checked under the same policy version, the six scores and labels, and heatmap details including stability. The app excludes the image, filename, account and study IDs. Avoid personal or identifying information in questions. Conversations are separate for each provider. Requests can incur charges. Review provider data handling before enabling external processing. The local summary remains available without a key or if a request fails. The app accepts up to 2,000 characters per question and ten questions per minute per account.

## Amazon Bedrock Guardrails

The local checkout uses the published version 1 of **ColonXAI-Research-Chat** in Stockholm (`eu-north-1`). The local `.env` already contains the ID. Keep AWS credentials outside the workspace. Boto3 uses the configured AWS profile or role. For deployment, grant the server role [bedrock:ApplyGuardrail](https://docs.aws.amazon.com/bedrock/latest/userguide/guardrails-permissions.html) on the specific guardrail ARN. The runtime needs no access to create or edit guardrails.

Django calls [ApplyGuardrail](https://docs.aws.amazon.com/bedrock/latest/userguide/guardrails-use-independent-api.html) with the full question as INPUT and the model reply as OUTPUT. AWS sees this text, including attempts that are blocked. Images, study IDs and account details are excluded by the app. Do not include patient identifiers in questions. Only an explicit NONE decision passes. An intervention stops the exchange. Configuration failures, unavailable checks and unknown decisions pause chat. The local classifier and summary remain usable. Older exchanges are still readable but are excluded from provider context if they lack the current policy stamp.

The [policy file](deploy/colonxai-guardrail.json) configures prompt attack, harmful content, personal information and individual medical decision filters. Classification can miss sensitive content or block legitimate questions. The guardrail does not validate model accuracy, medical advice or clinical suitability. Review [sensitive information filter limitations](https://docs.aws.amazon.com/bedrock/latest/userguide/guardrails-sensitive-filters.html) before changing policies.

### Fresh setup or a separate AWS account

Use a numbered guardrail version. To use an existing deployment, set `BEDROCK_REGION`, `BEDROCK_GUARDRAIL_ID` and `BEDROCK_GUARDRAIL_VERSION` in the root `.env`. To provision a new guardrail only, run `.venv/bin/python manage.py setup_guardrail --region eu-north-1` with an AWS identity allowed to list, create, read and publish guardrails. Copy its three printed values into the corresponding settings. The command refuses to modify a same-name resource. Local policy edits do not update deployed versions. Review and publish changes in AWS, update the version and restart Django.

Run `.venv/bin/python manage.py check_guardrail` to send five synthetic checks to AWS. Live checks and chat requests can incur [AWS usage charges](https://aws.amazon.com/bedrock/pricing/). Ordinary Django tests mock AWS and the chat providers.

## What the model does

The server runs the six-class ViT-Small checkpoint locally on CPU. The 224 × 224 preprocessing matches the notebook's sharpening, Laplacian enhancement and ImageNet normalization. Multi-layer Grad-CAM differentiates the predicted class logit at the pre-attention normalization layer of each of the last four blocks. It discards the class token, averages positive maps after scaling each by its maximum, and interpolates the 14 × 14 grid for display. The predicted class and probabilities use the original input alone.

A separate mirror check computes the Pearson correlation between the original map and the horizontally flipped input's map after realignment, both targeting the same class. Below 0.5 (a heuristic), the interface warns and withholds the peak from explanations. A flat map shows no overlay. A consistent map still cannot establish lesion location.

Existing saved analyses retain their original Grad-CAM++ results. Upload the source image for direct comparison or use **Reanalyze saved preview** to create a separate result from the stored JPEG. JPEG conversion and resizing can affect scores.

Run `.venv/bin/python manage.py check_cam` to compare the two methods on 10 non-demo test images per class after skipping the first 10 in each class. It also tests how much the original class logit drops when replacing the 39 highest-ranked patches with the normalization mean compared with three random masks. Masking can introduce artifacts. Neither check measures overlap with annotated lesions.

The first request loads the model. Built-in sample results are cached in memory.

The notebook GCN builds graphs over cohorts of embeddings using a fitted PCA transform. This app serves individual images, so the scores and heatmap both come from ViT-Small. Every input gets a top class even on unrelated images. Heatmaps can highlight instrument overlays and borders. They do not segment lesions. Use only de-identified research images and seek expert review. This prototype has no clinical validation.

## Data and operations

- Keep `.env` out of Git and backed up securely, separate from `db.sqlite3`. Losing `DATA_KEY` loses access to encrypted fields. Changing `DJANGO_SECRET_KEY` also changes the keyed email lookup and requires an account migration. The initializer refuses to overwrite existing keys or initialize over a database.
- Emails, re-encoded images, heatmaps, scores, peak locations and AI text use [AES-256-GCM](https://cryptography.io/en/latest/hazmat/primitives/aead/) with random nonces and context binding. Django uses Argon2 for passwords. Database IDs, ownership relationships, timestamps and session metadata are outside field encryption. Anyone with both database and keys can decrypt records.
- Uploaded JPEGs and PNGs are limited to 10 MB, 16 megapixels and a minimum side length of 32 pixels. The stored preview is a JPEG with a maximum side of 1440 pixels. File metadata and names are discarded. Any identifying text burned into pixels will remain visible. **History** lets the owner remove a saved analysis. Deletion does not erase backups.
- This local server uses HTTP on loopback. Before network deployment configure TLS, set `HTTPS=1` and `ALLOWED_HOSTS` to your comma-separated hosts, use a production WSGI server, enforce request limits upstream, and review [Django deployment settings](https://docs.djangoproject.com/en/5.2/howto/deployment/checklist/). Use managed secret storage and a shared rate limiter for multiple workers. Current throttling is per process. Account registration is open and email verification is not configured.

## Verification

```sh
.venv/bin/python manage.py check
.venv/bin/python manage.py test
npm --prefix frontend run build
```

The model integration test uses an isolated database and runs when the checkpoint exists. Provider tests mock Gemini and OpenAI and make no paid calls.
