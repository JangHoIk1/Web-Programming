"""Curated scouting catalog: which VALORANT abilities Skywatch analyses."""
from __future__ import annotations

# category order used by the UI
CATEGORIES = ["setup", "recon", "smoke", "damage", "flash"]

# ability id -> (display name, agent id, category)
ABILITIES: dict[str, tuple[str, str, str]] = {
    # --- setup: placeable / anchored utility --------------------------------
    "trapwire": ("Trapwire", "cypher", "setup"),
    "cyber-cage": ("Cyber Cage", "cypher", "setup"),
    "alarmbot": ("Alarmbot", "killjoy", "setup"),
    "turret": ("Turret", "killjoy", "setup"),
    "arc-rose": ("Arc Rose", "vyse", "setup"),
    "shear": ("Shear", "vyse", "setup"),
    "razorvine": ("Razorvine", "vyse", "setup"),
    "trademark": ("Trademark", "chamber", "setup"),
    "sonic-sensor": ("Sonic Sensor", "deadlock", "setup"),
    "barrier-mesh": ("Barrier Mesh", "deadlock", "setup"),
    "gravnet": ("GravNet", "deadlock", "setup"),
    "barrier-orb": ("Barrier Orb", "sage", "setup"),
    "slow-orb": ("Slow Orb", "sage", "setup"),
    "rendezvous": ("Rendezvous", "chamber", "setup"),
    "special-delivery": ("Special Delivery", "tejo", "setup"),
    "cove": ("Cove", "harbor", "setup"),
    "cascade": ("Cascade", "harbor", "setup"),
    "high-tide": ("High Tide", "harbor", "setup"),
    "spycam": ("Spycam", "cypher", "setup"),
    # --- recon ----------------------------------------------------------------
    "recon-bolt": ("Recon Bolt", "sova", "recon"),
    "owl-drone": ("Owl Drone", "sova", "recon"),
    "haunt": ("Haunt", "fade", "recon"),
    "prowler": ("Prowler", "fade", "recon"),
    "stealth-drone": ("Stealth Drone", "tejo", "recon"),
    # --- smokes / vision denial ----------------------------------------------
    "dark-cover": ("Dark Cover", "omen", "smoke"),
    "sky-smoke": ("Sky Smoke", "brimstone", "smoke"),
    "toxic-screen": ("Toxic Screen", "viper", "smoke"),
    "poison-cloud": ("Poison Cloud", "viper", "smoke"),
    "cloudburst": ("Cloudburst", "jett", "smoke"),
    "ruse": ("Ruse", "clove", "smoke"),
    "nebula-dissipate": ("Nebula", "astra", "smoke"),
    "fast-lane": ("Fast Lane", "neon", "smoke"),
    "viper's-pit": ("Viper's Pit", "viper", "smoke"),
    # --- damage / area denial ------------------------------------------------
    "nanoswarm": ("Nanoswarm", "killjoy", "damage"),
    "snake-bite": ("Snake Bite", "viper", "damage"),
    "incendiary": ("Incendiary", "brimstone", "damage"),
    "shock-bolt": ("Shock Bolt", "sova", "damage"),
    "aftershock": ("Aftershock", "breach", "damage"),
    "paint-shells": ("Paint Shells", "raze", "damage"),
    "boom-bot": ("Boom Bot", "raze", "damage"),
    "frag-ment": ("Frag/Ment", "kay/o", "damage"),
    "mosh-pit": ("Mosh Pit", "gekko", "damage"),
    "gravity-well": ("Gravity Well", "astra", "damage"),
    "fault-line": ("Fault Line", "breach", "damage"),
    # --- flash ----------------------------------------------------------------
    "paranoia": ("Paranoia", "omen", "flash"),
    "flashpoint": ("Flashpoint", "breach", "flash"),
    "flash-drive": ("Flash Drive", "kay/o", "flash"),
    "guiding-light": ("Guiding Light", "skye", "flash"),
    "curveball": ("Curveball", "phoenix", "flash"),
    "blindside": ("Blindside", "yoru", "flash"),
    "blaze": ("Blaze", "phoenix", "flash"),
    "dizzy": ("Dizzy", "gekko", "flash"),
    "leer": ("Leer", "reyna", "flash"),
}

AGENT_NAMES = {
    "kay/o": "KAY/O",
    "killjoy": "Killjoy",
    "viper": "Viper",
    "sova": "Sova",
    "cypher": "Cypher",
    "breach": "Breach",
    "brimstone": "Brimstone",
    "raze": "Raze",
    "omen": "Omen",
    "jett": "Jett",
    "sage": "Sage",
    "phoenix": "Phoenix",
    "reyna": "Reyna",
    "neon": "Neon",
    "yoru": "Yoru",
    "astra": "Astra",
    "fade": "Fade",
    "harbor": "Harbor",
    "gekko": "Gekko",
    "deadlock": "Deadlock",
    "iso": "Iso",
    "clove": "Clove",
    "vyse": "Vyse",
    "tejo": "Tejo",
    "waylay": "Waylay",
    "miks": "Miks",
    "veto": "Veto",
    "skye": "Skye",
    "chamber": "Chamber",
}


def agent_name(agent_id: str) -> str:
    return AGENT_NAMES.get(agent_id, agent_id.replace("-", " ").title())


def display_map_name(map_id: str) -> str:
    return map_id.replace("_", " ").title()


def clean_team_name(name: str) -> str:
    """GRID broadcast names sometimes carry a seeding suffix like 'LOUD (1)'."""
    import re

    return re.sub(r"\s*\(\d+\)\s*$", "", name).strip()
