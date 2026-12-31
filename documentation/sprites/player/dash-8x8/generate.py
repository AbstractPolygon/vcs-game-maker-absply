#!/usr/bin/env python3
"""Generates the 8x8, 3-frame dash in this folder (see
../../export_sprite.py for the formats). Same character as ../run-cycle-8x8."""
import os
import sys

sys.dont_write_bytecode = True
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..'))
from export_sprite import export  # noqa: E402

# Facing right. The player dashing forward in a quick burst. Starts on the
# run's first frame, launches leaning forward off the back foot, then holds one
# dash pose, low and leaning into it with the head out in front, the arms swept
# straight back from the shoulders, the front leg bent at the knee with the
# thigh out in front and the shin straight down, the back leg stretched out
# behind. Hold the last frame for as long as the dash lasts: it stays still, so
# it doesn't jitter. Only the pose is drawn: the game moves the sprite forward
# fast.
FRAMES = [
    # 1 running in, as in the run's frame 1
    """
    ....##..
    ....##..
    ....#.#.
    ...###..
    ..#.#...
    ...#.#..
    .##..#..
    ......#.
    """,
    # 2 launching: leaning forward, pushing off the back foot, the arms swinging back
    """
    .....##.
    .....##.
    ....##..
    ...#.#..
    ..#.#...
    ...##...
    ..#..#..
    .#....#.
    """,
    # 3 dashing: low, arms swept back, front knee bent, back leg out behind; hold this
    """
    ........
    .....##.
    .....##.
    ..####..
    ....#...
    ...####.
    ..#...#.
    .#....#.
    """,
]

# NTSC frames: 3, 2, 3
FRAME_MS = [50, 33, 50]

export(FRAMES, os.path.dirname(os.path.abspath(__file__)), 'dash-8x8', 'dash', 'dash', frame_ms=FRAME_MS)
