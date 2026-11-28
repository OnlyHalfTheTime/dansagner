---
title: "NAStalgia"
date: 2026-08-20
description: "Spare desktop turned headless 24-drive storage server."
tags:
  - hardware
  - storage
  - zfs
  - truenas
summary: "A spare Z390 desktop, three HBAs and three 8-bay enclosures running TrueNAS: 24 drives in a pool laid out to survive losing an entire enclosure. Home of Plex and most of my VMs."
---

The main server. Built from parts on hand plus some very generous donations, to replace a failing TrueNAS box. It holds the media library, Plex, and most of the VMs that run the [homelab](../homelab/index.md).

## Stack

- **Board / CPU:** Gigabyte Z390, Intel F-series (no iGPU; runs headless)
- **RAM:** 48 GB
- **Storage I/O:** 3 SAS HBAs to 3 iStarUSA 8-bay enclosures (SFF-8644)
- **OS:** TrueNAS SCALE, stable release
- **media-pool:** 24x 4 TB, four 6-wide RAIDZ2 vdevs, one drive per enclosure bank per vdev
- **vm-pool:** 2x 2 TB SATA SSD mirror
- **plex-appdata-pool:** 2x 256 GB NVMe mirror, Plex's database only
- **boot-pool:** 2x 256 GB SATA SSD mirror
- **Backups:** nightly to [truebak](../backup-server/index.md)

## Notes

- The pool survives a dead drive, a dead bank, or a dead enclosure.
- Drives are tracked by serial, enclosure and bay. The fault LEDs don't work.
- Cold spares live on top of the server. Used drives fail; it's the deal.
- Onboard Intel NIC needs TSO/GSO/GRO and EEE off (e1000e hardware hang bug), set in TrueNAS init scripts.
- Weekly scrubs, Sundays.
- Writeup: [Migrating Plex, new NAS build](../../posts/plex-migration-to-nastalgia/index.md)
