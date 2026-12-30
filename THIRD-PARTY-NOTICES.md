# Third-party notices

## antigravity-Codex-Claude-effort-slider

The effort slider and motion styles incorporate code from [LLYSH-HANNARI/antigravity-Codex-Claude-effort-slider](https://github.com/LLYSH-HANNARI/antigravity-Codex-Claude-effort-slider/tree/c45c3fccaba43d238bce22d5023d7233e4be5ec1), distributed under the following license:

MIT License

Copyright (c) 2026 月上寒

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.


## agy-wallpaper-prism and dsh-wallpaper-engine

The Scene package and texture decoder, Puppet Warp parser and compositor, and
WebGL2 skinning code adapt [Wallpaper Prism 2.5.2](https://github.com/azwosile/agy-wallpaper-prism/tree/2ecfe631051f15fbace0e431f3c7a4b3b472f760),
which declares the MIT license. The BGM extraction flow and the boolean/combo
property mapping also follow this version's Scene implementation. Its package decoder credits
[dsh-wallpaper-engine](https://github.com/elysia395/dsh-wallpaper-engine/blob/main/LICENSE).

MIT License

Copyright (c) 2026 Wallpaper Prism contributors (azwosile/agy-wallpaper-prism)  
Copyright (c) 2026 elysia395

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.


## @material/material-color-utilities

Dynamic wallpaper color quantization, scoring, HCT color space, and Material 3
tonal schemes (`sidecars/agy_theme/vendor/material_color_utilities.mjs` and
`material_color_utilities.iife.js`) are bundled from
[@material/material-color-utilities](https://github.com/material-foundation/material-color-utilities)
v0.4.0 under the Apache License, Version 2.0:

Copyright 2021 Google LLC

Licensed under the Apache License, Version 2.0 (the "License");
you may not use this file except in compliance with the License.
You may obtain a copy of the License at

    http://www.apache.org/licenses/LICENSE-2.0

A full copy of the Apache License, Version 2.0 is included in this repository at
[LICENSES/APACHE-2.0.txt](LICENSES/APACHE-2.0.txt). Upstream v0.4.0 does not ship
a separate `NOTICE` file.

Unless required by applicable law or agreed to in writing, software
distributed under the License is distributed on an "AS IS" BASIS,
WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
See the License for the specific language governing permissions and
limitations under the License.


## webwallgl

Interactive Wallpaper Engine scene rendering (`sidecars/agy_theme/vendor/webwallgl.global.min.js`)
is bundled from [oneincase/webwallgl](https://github.com/oneincase/webwallgl) v3.5.1
(upstream commit `faf6a29b4b2cbdb5d95b03ff13e225314f426806`) under the MIT License.
Compared with upstream `webwallgl@3.5.1`, this bundled copy carries only a minimal loopback
base URL hook in WebWallGL's own font-loading layer so local system/workshop fonts can be
served from the plugin's localhost HTTP server:

MIT License

Copyright (c) oneincase

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.


### Embedded Dependencies Inside `webwallgl.global.min.js`

The following third-party libraries are embedded unmodified inside the upstream
`webwallgl@3.5.1` bundle (distinct from the local WebWallGL font-loading hook noted above):

#### Mediabunny v1.56.0 (MPL-2.0)

Locked by upstream `webwallgl@3.5.1` (`faf6a29b4b2cbdb5d95b03ff13e225314f426806`),
distributed under the Mozilla Public License, Version 2.0 (MPL-2.0):

- Source code (MPL-2.0 §3.2(a)): <https://github.com/Vanilagy/mediabunny/tree/v1.56.0>
- License text: <https://mozilla.org/MPL/2.0/>
- Copyright (c) 2026-present, Vanilagy and contributors

This Source Code Form is subject to the terms of the Mozilla Public
License, v. 2.0. If a copy of the MPL was not distributed with this
file, You can obtain one at <https://mozilla.org/MPL/2.0/>.

#### AMD FidelityFX SDK v1.1.4 (MIT)

Copyright (C) 2024 Advanced Micro Devices, Inc.

Distributed under the MIT License; its complete license notice header is preserved
inside `sidecars/agy_theme/vendor/webwallgl.global.min.js`.
