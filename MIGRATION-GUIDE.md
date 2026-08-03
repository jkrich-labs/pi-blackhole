# Migration Guide — Old Config to New Config

This document explains how to migrate from the legacy pi-vcc config keys to the new unified config surface. Legacy mode keys are migrated in memory, but the retired `compactAfterTokens` and `midRunCompaction` trigger settings are ignored and require an explicit Pi settings update.

## What Changed

### Key Replacements

| Old Key | New Key(s) | Why |
|---------|-----------|-----|
| `overrideDefaultCompaction` | `compactionEngine` | "Override" was misleading. The new name says what it does: choose the engine |
| `noAutoCompact` | `compaction` | Double-negative removed. Set `compaction: "manual"` instead |
| `passive` | `compaction` + `memory` | Nuclear switch split into independent concerns |
| (implicit) | `tailBehavior` | Brand new — controls visible transcript length after compaction |

### Semantic Changes

**Pi now owns compaction timing.** Blackhole no longer registers token-threshold, `turn_end`, or `agent_end` compaction triggers. `memory` controls only OM workers and injection; `compaction` controls whether Blackhole customizes Pi's native summary. Explicit `/blackhole` remains available in every mode.

**Tail behavior now applies only to explicit `/blackhole`.** Native compaction always preserves Pi's prepared cut, including split-turn prefixes. Existing `tailBehavior` values continue to control the explicit command.

## Migration Mapping

### When migration happens

Migration runs **in memory at config load time**. The on-disk file is never mutated. This means:

- Legacy mode keys continue to work after in-memory migration; retired trigger keys do not
- Migration is idempotent (old keys are removed from the parsed object, so it only runs once)
- NixOS / read-only config files are unaffected

### Mapping Table

| Old Config | Migration Result | Notes |
|-----------|-----------------|-------|
| `{}` (empty / no file) | `compaction: "auto"`, `compactionEngine: "blackhole"`, `tailBehavior: "minimal"` | New defaults for fresh installs |
| `{ "overrideDefaultCompaction": true }` | `compactionEngine: "blackhole"`, `tailBehavior: "minimal"` | Preserves aggressive cut for existing users |
| `{ "noAutoCompact": true }` | `compaction: "manual"` | `/blackhole` still works |
| `{ "passive": true }` | `compaction: "off"`, `memory: false` | Blackhole disabled; Pi handles compaction normally. Was a nuclear switch in old config |
| `{ "memory": false }` | `memory: false` only | Compaction NOT blocked — add `compaction: "manual"` if needed |
| `{ "overrideDefaultCompaction": true, "noAutoCompact": true }` | `compactionEngine: "blackhole"`, `compaction: "manual"`, `tailBehavior: "minimal"` | Combined migration |
| `{ "overrideDefaultCompaction": true, "passive": true }` | `compactionEngine: "blackhole"`, `compaction: "off"`, `memory: false` | Passive wins for compaction |

### Migrating retired trigger settings

Blackhole does **not** migrate `compactAfterTokens` or `midRunCompaction`; both keys are ignored. Automatic timing now comes from Pi's `compaction` settings. Set them globally in `~/.pi/agent/settings.json` or per project in `.pi/settings.json`:

```jsonc
{
  "compaction": {
    "enabled": true,
    "reserveTokens": 19000
  }
}
```

Pi starts compaction when the next context exceeds `contextWindow - reserveTokens`. To reproduce an old absolute threshold for one model, use:

```text
reserveTokens = model contextWindow - old compactAfterTokens
```

For example, an old `compactAfterTokens: 81000` threshold on a 100,000-token model becomes `reserveTokens: 19000`. One reserve value applies across models, so an absolute old threshold cannot stay identical when you switch among models with different context windows. `midRunCompaction` has no Blackhole replacement: the cooperative mid-run check is now part of Pi's native compaction lifecycle.

### When migration does NOT happen

If new keys are present in the config file, no migration runs. New keys take priority.

```jsonc
// Mixed: new keys win, old keys ignored
{
  "overrideDefaultCompaction": true,  // ignored
  "compaction": "manual"              // wins
}
```

## Step-by-Step Migration

### Step 1: Check your current config

```bash
cat ~/.pi/agent/pi-blackhole/pi-blackhole-config.json
```

If you have `overrideDefaultCompaction`, `noAutoCompact`, or `passive`, Blackhole migrates those mode keys automatically. If you have `compactAfterTokens` or `midRunCompaction`, update Pi's settings using the formula above; those trigger keys are ignored.

### Step 2: Optional — Update to new keys

To explicitly adopt the new config, replace old keys with new ones using the mapping table above.

**Before (old config):**
```json
{
  "overrideDefaultCompaction": true,
  "noAutoCompact": false,
  "passive": false,
  "memory": true
}
```

**After (new config) — equivalent Blackhole mode and explicit-command cut:**
```json
{
  "compaction": "auto",
  "compactionEngine": "blackhole",
  "tailBehavior": "minimal",
  "memory": true
}
```

Note `tailBehavior: "minimal"` preserves the old aggressive cut only for explicit `/blackhole`. Native threshold/overflow compaction always keeps Pi's prepared tail.

### Step 3: Optional — Use Pi's gentler cut for explicit `/blackhole`

If you want `/blackhole` to keep Pi's prepared visible-tail boundary when one is available, change `tailBehavior`:

```json
{
  "compaction": "auto",
  "compactionEngine": "blackhole",
  "tailBehavior": "pi-default",
  "memory": true
}
```

### Step 4: Verify

Open the config overlay to see your current settings:

```
/blackhole configure
```

Or check the status overlay:

```
/blackhole-memory
```

## Common Scenarios

### "I had `overrideDefaultCompaction: true` and want the same behavior"

Migration handles the summary engine and explicit command: `compactionEngine: "blackhole"`, `tailBehavior: "minimal"`. The aggressive cut is preserved for `/blackhole`; native automatic compaction uses Pi's prepared cut and Pi's threshold.

To explicitly confirm in config:
```json
{ "compactionEngine": "blackhole", "tailBehavior": "minimal" }
```

### "I had `compactAfterTokens` or `midRunCompaction`"

Those keys no longer affect runtime behavior. Configure Pi's `compaction.reserveTokens` using the conversion above. Leave Pi compaction enabled to get cooperative checks during long tool loops.

### "I had `memory: false` and want Pi to own compaction"

Use:
```json
{ "memory": false, "compaction": "off" }
```

Pi continues native compaction; Blackhole does not initiate it.

### "I want Pi's default compaction back (no blackhole)"

```json
{ "compactionEngine": "pi-default" }
```

Blackhole registers no compaction trigger. This setting leaves Pi's native summary unchanged.

### "I want the aggressive pi-vcc cut for /blackhole but Pi's native cut otherwise"

This is the default: native compaction preserves Pi's prepared cut, while `/blackhole` uses `tailBehavior: "minimal"`.

### "I want backup before migrating"

Config files are never mutated by migration. Migration runs on the **in-memory parsed object**. Your on-disk config file is untouched. To be extra safe:

```bash
cp ~/.pi/agent/pi-blackhole/pi-blackhole-config.json ~/.pi/agent/pi-blackhole/pi-blackhole-config.json.bak
```

## NixOS / Read-Only Filesystem Notes

- Migration is purely in-memory — no writes to disk
- The old config file remains exactly as-is on disk
- Environment variables can override the new keys without touching the file
- The `/blackhole om-off` / `om-on` subcommands try to save but handle failure gracefully
