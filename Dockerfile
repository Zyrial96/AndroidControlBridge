FROM node@sha256:bb1bfa8eeb0ecbb463fc52f1b689d147b73f53cc57ab6cf0d22eb27504e27070
WORKDIR /app
ENV PLAYWRIGHT_BROWSERS_PATH=/opt/browsers
COPY package*.json ./
RUN npm ci --omit=dev --ignore-scripts --no-audit --no-fund && \
    node node_modules/playwright-core/cli.js install chromium --no-shell --with-deps && \
    ln -s "$(node -p "require('playwright-core').chromium.executablePath()")" /usr/local/bin/bridge-chrome
COPY Verify.java ./
RUN apt-get update && DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends openjdk-17-jdk-headless && \
    javac --release 17 Verify.java && rm -rf /var/lib/apt/lists/*
COPY wasmdroid/ ./wasmdroid/
COPY *.mjs ./
COPY probe/ ./probe/
USER node
ENV HOME=/tmp CHROME_BIN=/usr/local/bin/bridge-chrome BRIDGE_DATA=/data
RUN bridge-chrome --version && node --check phone.mjs
HEALTHCHECK --interval=30s --timeout=8s --start-period=300s --retries=3 CMD ["node","bridge.mjs","health"]
CMD ["node","start.mjs"]
