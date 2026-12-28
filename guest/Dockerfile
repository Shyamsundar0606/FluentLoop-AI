FROM debian:bookworm-slim AS speech
RUN apt-get update && apt-get install -y --no-install-recommends curl ca-certificates
RUN curl -fsSL --retry 3 https://github.com/rhasspy/piper/releases/download/2023.11.14-2/piper_linux_x86_64.tar.gz -o p.tgz && \
    echo 'a50cb45f355b7af1f6d758c1b360717877ba0a398cc8cbe6d2a7a3a26e225992  p.tgz' | sha256sum -c - && tar xzf p.tgz
WORKDIR /piper
ARG MODEL=https://huggingface.co/rhasspy/piper-voices/resolve/6992629d6fdfcf57cbf19cae34e747a532a390f6/fr/fr_FR/siwis/low/fr_FR-siwis-low.onnx
RUN curl -fsSL --retry 3 "$MODEL" -o fr.onnx && curl -fsSL --retry 3 "$MODEL.json" -o fr.onnx.json && \
    echo 'a7b7dcaf87229b32af8275cb1a719371234ea677bc0313d2289d5c50ab0ac53d  fr.onnx' | sha256sum -c -
FROM node:24-bookworm-slim
COPY --from=speech /piper /opt/piper
ENV LD_LIBRARY_PATH=/opt/piper
RUN echo Bonjour | /opt/piper/piper -m /opt/piper/fr.onnx --output_raw | head -c 2048 > /tmp/sample && test -s /tmp/sample
WORKDIR /app
COPY --chown=node:node server.mjs catalog.json ./
COPY --chown=node:node public/index.html public/app.js public/style.css ./public/
USER node
CMD ["node", "server.mjs"]
