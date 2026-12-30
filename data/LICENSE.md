# Data licence

The data in this folder (except `geo/`) and the text written for the India Under Construction site are
licensed under **Creative Commons Attribution 4.0 International (CC BY 4.0)**:
https://creativecommons.org/licenses/by/4.0/

You may share and adapt it for any purpose, including commercially, as long as you give credit:

> Data: India Under Construction (link to the site), CC BY 4.0

Third-party data inside this folder keeps its own terms:

- `macro.json`: income figures from the World Bank (CC BY 4.0). Credit the World Bank too.
- `news.json`: headlines and links from the Press Information Bureau and News On AIR. Each item
  links to its original release.
- `geo/routes.json`: expressway shapes from OpenStreetMap, © OpenStreetMap contributors, available
  under the Open Database License (ODbL 1.0, https://opendatacommons.org/licenses/odbl/). Made by
  `scripts/build_routes.py` from Geofabrik's India extract. Credit: "© OpenStreetMap contributors".
- `geo/metro.json`: city metro lines and stations from OpenStreetMap, © OpenStreetMap contributors,
  ODbL 1.0. Made by `scripts/build_metro.py` from Geofabrik's India extract.
- `geo/states.json`, `geo/mask.json`: simplified from DataMeet's state boundaries (https://github.com/datameet/maps, States/Admin2),
  CC BY 4.0. Credit: "Boundaries: DataMeet India community, CC BY 4.0". In `geo/states.json` the coast, harbours,
  creeks and lagoons are cut with water from OpenStreetMap, © OpenStreetMap contributors, so that file is available
  under the ODbL 1.0. So is `geo/mask.json`, whose outline follows OpenStreetMap's shore around Mumbai.
- `photos.json` and the pictures in `assets/photos`: each photo keeps its own terms, named in its entry with the
  photographer and source (Creative Commons, Free Art License, GODL-India or the Press Information Bureau's
  copyright policy). Ours are resized copies. The CC BY 4.0 licence above does not cover them.
- The street base map (not in this repository) is © OpenStreetMap contributors, ODbL.

No warranty: figures may be incomplete or out of date. See the site's Terms page.
