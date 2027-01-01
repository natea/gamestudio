# MiniMax-Music3 test scripts

The scripts used on the DGX Spark to measure MiniMax-Music3. The results are in `openspec/changes/explore-minimax-music-on-spark/design.md`. The studio does not use them.

They expect to live in `~/minimax-music3` on the Spark: `guard.sh` at the top and the rest in `scripts/`. Start every heavy run through `guard.sh`, which stops at 80 C. At 88 C WanGP's own guard stops WanGP too.
