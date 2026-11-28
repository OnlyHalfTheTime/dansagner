---
title: "truebak"
date: 2026-11-20
description: "Retired Datto appliance turned nightly backup target."
tags:
  - hardware
  - storage
  - zfs
  - truenas
  - backup
summary: "A 4-bay Datto ALTO XL running TrueNAS. Every night it takes ZFS replication of NAStalgia's VMs and Plex data, plus rsync of the irreplaceable folders and my laptop, then spins its drives down until the next night."
---

The backup box for [NAStalgia](../storage-server/index.md). It holds copies, not originals, and spends most of the day asleep.

## Stack

- **Hardware:** Datto ALTO XL (4 bays), 8 GB DDR3, 60 GB boot SSD
- **OS:** TrueNAS CE
- **Pool `bak`:** 4x 2 TB WD Re in RAIDZ1, about 5 TiB usable
- **Upgrade path:** swap in 8 TB drives one at a time, about 20 TiB usable
- **Spares:** a shelf of burned-in 2 TB and 3 TB drives

## What it backs up

| Time | Job |
|---|---|
| 11:30 PM | Laptop home directory (rsync over SSH, systemd timer) |
| 11:45 PM | Selected media-pool folders (TrueNAS rsync task) |
| 12:00 AM | Plex appdata + all VM disks (ZFS replication) |
| 12:45 AM | Snapshots of the rsync targets, kept 8 weeks |

## Notes

- Every drive was burned in with `badblocks` before it went in.
- System dataset on the boot SSD, 60-minute HDD standby. The drives wake once a night.
- Weekly scrubs instead of SMART tests.
- Failures alert to Telegram.
- Restore tested: files from `.zfs/snapshot/`, and a cloned VM disk.
- Writeup: [One Good Turn: A Retired Datto Becomes My Backup Box](../../posts/truebak-datto-backup-box/index.md)
