FROM node:22-alpine
WORKDIR /app
COPY package.json ./
COPY src ./src
USER node
HEALTHCHECK --interval=30s --timeout=3s CMD node -e "import('./src/validator.mjs').then(() => process.exit(0))" || exit 1
CMD ["node", "--test"]
