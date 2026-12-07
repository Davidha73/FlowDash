FROM node:20-alpine

WORKDIR /app
COPY package.json server.js ./
COPY src ./src
COPY public ./public

ENV HOST=0.0.0.0
ENV PORT=3457
ENV NOTES_DIR=/notes

EXPOSE 3457

CMD ["node", "server.js"]
