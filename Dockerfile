FROM node:20-alpine AS build
WORKDIR /app

ENV NODE_OPTIONS=--openssl-legacy-provider

COPY package.json yarn.lock ./
RUN yarn install --frozen-lockfile

COPY . .
RUN yarn build

FROM nginx:alpine AS dist

COPY --from=build /app/build /usr/share/nginx/html

EXPOSE 80
