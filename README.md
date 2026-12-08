# Capitalista – partidas privadas online

Juego de cartas Capitalista con baraja española (2–10, J, Q, K, A), para jugar desde el móvil o el ordenador.
Una persona crea una sala, comparte el código de 4 letras (o el enlace) y los demás se unen. El creador pulsa **Empezar** cuando hay al menos 2 jugadores. Mientras la sala exista se lleva un marcador de partidas ganadas (🏆), perdidas (💸) y jugadas.

## Probarlo en tu ordenador

Necesitas [Node.js](https://nodejs.org) 18 o superior.

```bash
npm install
npm start
```

Abre http://localhost:3000. Para jugar con móviles conectados a la misma wifi, abre en ellos `http://IP-DE-TU-ORDENADOR:3000`.

## Publicarlo gratis en internet (Render)

1. Sube esta carpeta a un repositorio de GitHub.
2. En https://render.com → **New → Web Service** → elige el repositorio.
3. Configuración: Runtime **Node**, Build command `npm install`, Start command `npm start`, plan **Free**.
4. Te dará una dirección tipo `https://capitalista-xxxx.onrender.com`: compártela con tus amigos.

En el plan gratuito, el servidor se duerme tras un rato sin uso y tarda ~30–60 s en despertar la primera vez. Las salas viven en memoria: si el servidor se reinicia, se pierden las salas y el marcador.
Sirve igual cualquier otro servicio que ejecute Node (Railway, Fly.io, un VPS…).

## Reglas implementadas

- Orden de menor a mayor: 3, 4, 5, 6, 7, 8, 9, 10, J, Q, K, A, 2. El 2 de oros es la carta más alta.
- Se reparten las 52 cartas entre todos (2 a 8 jugadores).
- Primera partida: empieza quien tiene el 3 de oros y debe tirarlo (solo o con más treses).
- Hay que tirar la misma cantidad de cartas que hay en la mesa (1, 2, 3 o 4 del mismo número), de valor igual o superior.
- Sobre un 10: solo 10 o menor. Sobre un 7: solo 7 u 8.
- El 2 de oros, tirado solo, cierra cualquier jugada (aunque sean dobles, un 7 o un 10). La mesa se limpia y vuelve a empezar quien lo ha tirado.
- Si tiras el mismo número que hay en la mesa, se salta el turno del siguiente. La mesa no se limpia: si te vuelve a tocar (por ejemplo, siendo 2 jugadores), puedes tirar otra vez el mismo número y volver a saltar, subir, o pasar. Si pasas, el saltado todavía puede responder: si tira, sigue la ronda; si también pasa, ganas tú la mano.
- Pasar es rendirse en esa mano: se puede pasar aunque se pueda tirar, pero quien pasa ya no vuelve a jugar hasta que se limpie la mesa. Cuando todos los demás han pasado, la mesa se limpia y empieza quien tiró las últimas cartas (aunque él también haya pasado después; si ya no tiene cartas, el siguiente).
- La partida acaba cuando solo queda uno con cartas: es el perdedor.
- Desde la segunda partida empieza el perdedor anterior, con lo que quiera, después del intercambio:
  - 4 o más jugadores: el 1º da sus 2 cartas más bajas al último y el último sus 2 más altas al 1º; el 2º da su carta más baja al penúltimo y el penúltimo su carta más alta al 2º.
  - 2 o 3 jugadores: solo el 1º y el último intercambian 1 carta (la más baja y la más alta).
  - El intercambio es automático y cada jugador ve qué ha dado y recibido.

## Otros detalles

- Si recargas la página o el móvil se bloquea, vuelves a tu sitio automáticamente.
- El creador de la sala puede expulsar jugadores y cancelar una partida (no cuenta en el marcador).
- Si alguien abandona en mitad de una partida, sus cartas se descartan y queda último.
- Quien entra con una partida en marcha mira y juega desde la siguiente.

## Pruebas

```bash
npm test
```

Comprueba las reglas y juega 20 partidas automáticas con 2, 3, 4 y 6 jugadores.
