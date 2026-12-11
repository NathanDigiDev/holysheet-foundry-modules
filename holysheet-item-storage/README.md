# HolySheet Item Storage

> **⚠️ Deprecated / Déprécié** — This module is no longer maintained and will receive no further updates. Existing installs keep working.
>
> Ce module n'est plus maintenu et ne recevra plus de mise à jour. Les installations existantes continuent de fonctionner.

Foundry VTT v14 module for shared item containers.

## MVP

- Mark or create Items as containers.
- Open a dedicated container window.
- GM can drop Items into the container from Foundry directories.
- Players can take entries into an owned/selected Actor inventory.
- Container contents are copied at drop time and removed/decremented when taken.
- Container Items can be dropped on the canvas to create clickable chest markers.
- GM can right-click a marker to lock or unlock it.

The module stores data in `flags.holysheet-item-storage` so it can stay portable across systems. When the HolySheet system is active, new containers are created as `equipment` Items with the `Contenant` category.

## Installation

Install from the Foundry setup screen using this manifest URL:

```text
https://github.com/NathanDigiDev/holysheet-foundry-modules/releases/latest/download/holysheet-item-storage-module.json
```

Then enable **HolySheet Item Storage** in your world module settings.

## Bugs

Please report issues on GitHub:

```text
https://github.com/NathanDigiDev/holysheet-foundry-modules/issues
```

## License

MIT.
