# Foto’s toevoegen

De galerij gebruikt per foto twee WebP-bestanden: een kleine thumbnail voor de overzichtspagina en een grotere versie voor de viewer. Zo hoeft een bezoeker met veel foto’s niet alle originelen meteen te downloaden. De eerste thumbnail laadt direct; de rest laadt pas wanneer nodig.

## Bestanden

Bewaar bestanden zo:

```text
assets/img/projectnaam.webp                 # grote versie
assets/img/thumbnails/projectnaam_thumb.webp # thumbnail
```

Gebruik korte, unieke namen in kleine letters. Exporteer foto’s als WebP; richtwaarden zijn 1600–2400 px breed voor de grote versie en 500–800 px voor de thumbnail. Houd de grote bestanden bij voorkeur onder ongeveer 500 KB en thumbnails onder 100 KB. De exacte kwaliteit hangt af van de foto.

## Galerij-item toevoegen

Kopieer een `<figure>` in `.work` in [index.html](index.html), pas de twee paden, alt-tekst en bijschrift aan:

```html
<figure data-media-type="image">
    <button type="button" aria-label="Open foto: projectnaam">
        <img
            src="assets/img/thumbnails/projectnaam_thumb.webp"
            data-full-src="assets/img/projectnaam.webp"
            alt="Korte beschrijving van de foto"
            loading="lazy"
            decoding="async"
        >
    </button>
    <figcaption>Projectnaam</figcaption>
</figure>
```

Laat `loading="lazy"` staan voor alle foto’s behalve eventueel de allereerste; die eerste mag `loading="eager"` en `fetchpriority="high"` gebruiken. Het script toont automatisch een laadvlak en houdt rekening met een ontbrekend of beschadigd bestand.

Voor grotere reeksen is het handig om export en naamgeving steeds gelijk te houden. Deze statische site maakt geen thumbnails automatisch: exporteer dus beide formaten vooraf en voeg de figure toe. De service worker die bestanden lokaal cachete is verwijderd. De browser kan nog steeds zijn gewone HTTP-cache gebruiken; die wordt bepaald door de host/server.
