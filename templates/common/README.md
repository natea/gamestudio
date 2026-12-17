# {{NAME}}

A {{DIMENSION}} web game made with {{ENGINE}}.

## Run it

You need [Bun](https://bun.sh). Game Studio and WanGP are not needed.

```
bun install
bun run dev
```

Open the address it prints. `bun run build` writes the finished game to `dist/`, which runs from any static web server.

## What is where

- `src/`: the game
- `assets/manifest.json`: every picture, model and sound, with its versions and how each was made
- `assets/versions/`: all versions of those files
- `public/assets/`: the versions the game uses now, named by id
