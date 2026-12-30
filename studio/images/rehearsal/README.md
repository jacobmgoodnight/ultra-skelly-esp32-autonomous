# Studio rehearsal artwork

## 3D model

`bones.js` is an adaptation of [Écorché by Charleeh](https://github.com/Charleeh/ecorche)
distributed under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/).
Source credits include [BodyParts3D](https://dbarchive.biosciencedbc.jp/en/bodyparts3d/),
© The Database Center for Life Science (DBCLS), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/),
and [Z-Anatomy](https://www.z-anatomy.com/) by Gauthier Kervyn,
[CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/).
See the [original notices](https://github.com/Charleeh/ecorche/blob/main/ATTRIBUTION.md).
The model license applies to the adapted geometry independently of the Studio application.

Studio uses a subset of the skeleton, omitting muscles, eyes, ear and nose cartilage.
It retains baked shading, groups the bones into seven articulated regions, and packs
them into a compressed offline script. Studio supplies custom materials, joint poses,
framing and lighting. The illustration uses the [existing eye artwork](../eyes/README.md)
as separate layers. It is a generic anatomical model, not a scan of the product.

The asset is ready to use. Maintainers can rebuild it from the repository root with
`node scripts/pack-rehearsal.cjs path/to/ecorche.glb`, then run
`node scripts/version-studio-assets.cjs`. The packer checks the SHA-256 of the
[original file](https://raw.githubusercontent.com/Charleeh/ecorche/main/model/ecorche.glb)
before processing it. No runtime download is required.

## Backdrop

`dusk.jpg` is a JPEG export of an original background made with the built-in
ImageGen tool. The model is rendered in WebGL independently of the backdrop.

**Generation prompt**

Square photographic still, empty atmospheric night exterior, for a tasteful premium Halloween product viewer backdrop. Extremely shallow depth of field, out of focus silhouettes of a very few bare gnarled oak branches framing only the far left and right edges against a dim smoky indigo twilight sky. A diffuse, subtle silver-blue haze from upper left behind the location where the product will be added later. Deep dark navy and desaturated cool violet shadows. Low-key, quiet, cinematic realism. The entire center 70 percent is empty luminous dark blue fog with soft texture, fading to nearly black toward bottom edge. No foreground objects, no product, no people or animals, no skeleton, no visible moon, no pumpkins, no buildings, no gravestones, no text or graphic marks. Photograph with an 85mm lens wide open, soft bokeh. Understated, no bright light sources.
