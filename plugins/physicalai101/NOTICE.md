# Third-party material

| Item | By | Licence | Where |
| --- | --- | --- | --- |
| SO-101 robot description and meshes | The Robot Studio (SO-ARM100) | Apache 2.0 | `web/robots/so101` |
| Microduck robot description | Pollen Robotics (microduck_rl) | Apache 2.0 | `web/robots/microduck` |
| Microduck 3D meshes | Pollen Robotics | **CC BY-NC-SA 4.0**: credit, non-commercial, share alike | `web/robots/microduck` (the three `.pack` files) and the picture `web/media/duck.webp` |
| Microduck policies | Pollen Robotics (microduck-policies) | Apache 2.0 | `web/policies` |
| SO-101 demonstration clip and joint data | LeRobot team ([svla_so101_pickplace](https://huggingface.co/datasets/lerobot/svla_so101_pickplace)) | Apache 2.0 | `web/media` |
| Small VLA for the SO-101 | Made for this project with the scripts in `training/` | Same as this project | `web/models` |
| MuJoCo | Google DeepMind | Apache 2.0 | `web/vendor/mujoco` |
| ONNX Runtime Web | Microsoft | MIT | `web/vendor/ort` |
| three.js | three.js authors | MIT | `web/vendor/three` |
| 32 household and workshop objects and their pictures | NVIDIA ([SimReady Assets](https://huggingface.co/datasets/nvidia/simready-assets)) | CC BY 4.0 | `web/objects` |
| 12 room photos (360°), their light, and two table textures | [Poly Haven](https://polyhaven.com) and its photographers | CC0 | `web/places` |
| 3D scan viewer (Spark 2.4) | World Labs | MIT | `web/vendor/spark` |
| OpenUSD file reader | three.js authors | MIT | `web/vendor/three/usd` |
| Parquet writer (hyparquet-writer, hyparquet) | hyparam | MIT | `web/vendor/record` |
| MP4 writer (mp4-muxer) | Vanilagy | MIT | `web/vendor/record` |
| Inter | The Inter Project Authors | SIL Open Font Licence 1.1 | `web/vendor/inter.woff2` |

Changes: for simulation, the SO-101 jaw collision shapes are replaced by simple contact pads when the app loads, and the Microduck gets invisible shapes so it can lie on the floor after a fall and hold things in its beak. Both robots’ mesh files are packed into one smaller file each (`meshes.pack`) with every triangle kept exactly. The page itself loads lighter copies with fewer triangles: `look.pack` for what you see and `touch.pack` for the physics. All three Microduck packs, and the picture drawn from them, stay under CC BY-NC-SA 4.0. The demonstration clip joins 4 of the dataset's 50 recordings, with the two cameras side by side at a smaller size, and joint angles kept at 10 a second.

The other places in the search are fetched from Poly Haven when someone picks one. Poly Haven is credited in the app and is not affiliated with this project.

The NVIDIA objects were converted to a smaller format: textures are resized, and simple solid shapes were added for the physics. Other SimReady objects are fetched from Hugging Face when someone adds them. Duck brains by other people are also fetched from their authors' own Hugging Face pages and are not included here; some of those pages do not state a licence. This project is not affiliated with NVIDIA, Hugging Face or Pollen Robotics.

A commercial version would need permission from Pollen Robotics for the meshes, or a different duck model.
