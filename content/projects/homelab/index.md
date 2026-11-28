---
title: "Homelab"
date: 2026-06-01
description: "Self-hosted services and dashboards."
tags:
  - homelab
  - networking
  - docker
summary: "The network and services that run the house: routing, DNS filtering, WiFi, monitoring, and a handful of VMs, all documented well enough that someone else could take over."
---

Everything that runs the house. Most of it lives as VMs on [NAStalgia](../storage-server/index.md), with a few small pieces on dedicated hardware so they keep working when the big box doesn't.

## Stack

- **Routing:** MikroTik router, with IoT devices split onto their own VLAN
- **WiFi:** UniFi access points, managed by UniFi OS Server in a VM
- **DNS:** two Pi-hole instances (one VM, one Raspberry Pi), with DNS to anything else blocked at the router
- **Services:** Debian VMs for Plex, Docker, UniFi, and a Minecraft server
- **Dashboard:** Homepage
- **Monitoring:** Uptime Kuma, twice (one on the server, one on the Pi, so the watcher has a watcher), alerting to Telegram
- **Auditing:** claudesrv, a small VM that runs a weekly read-only audit of the router, WiFi controller and NAS
- **Power:** UPS for the network gear
- **Docs:** an Obsidian vault written for my family, not for me

## Notes

- The goal is boring. Things should run without me, and if they don't, the docs should say what to do.
- Credentials live in a password manager with emergency access. Never in the docs.
- Writeup: [Using Claude to Document My Homelab](../../posts/using-claude-for-homelab-documentation/index.md)
