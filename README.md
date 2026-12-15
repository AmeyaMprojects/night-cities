# Night Cities

Four cities at night, drawn in light with p5.js: Mumbai, Tokyo, New York and Paris. Windows switch on and off as the night deepens toward 3 am and thins out before dawn, traffic streams along the streets as headlights and taillights, and the water reflects it all.

**Live:** https://ameyamprojects.github.io/night-cities/

![Night Cities: Mumbai at night, with lit towers above the bay and traffic along the sea road](img/screenshot.jpg)

- **Mumbai** — the Queen's Necklace: a curve of golden lamps along the bay, mid-rise blocks lit by sodium lamps and tubelights, black-and-yellow taxis and autos on the sea road, fairy lights on a few facades, a cable-stayed bridge far out on the water. Haze turns on the monsoon.
- **Tokyo** — towers with red aircraft lights, vertical neon signs in an invented script, rooftop screens, trains on the viaduct (none between the last train and the first), and a wet street where the crossing empties into a scramble.
- **New York** — a grid of towers with art deco crowns traced in light, a suspension bridge strung with cable lights, cabs on the river drive, steam off the rooftops.
- **Paris** — six-storey stone blocks under zinc mansards, lamps and plane trees on the quays, boats on the river, and an iron lattice tower lit gold until one, glittering for the first minutes of each hour.

Everything is generated; nothing is traced from a photograph.

Keys: 1–4 city · ← → move through the night (Shift for two hours) · H haze · Space pause · M sound.

Sound (p5.sound, off until you press Sound): a city hum and the wash of traffic, plus each city's own voices: horns and autos, train rumble and crossing chirps, sirens, boat horns and the bell on the hour.

Run locally: `python3 -m http.server 8455` and open http://127.0.0.1:8455/.

