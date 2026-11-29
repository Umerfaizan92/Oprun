function packMembership(configuration) {
  const packs = new Map(configuration.packs.map(pack => [pack.key, new Set()]));
  for (const item of configuration.activities) packs.get(item.pack_key)?.add(item.key);
  return packs;
}

function packConflicts(membership, history) {
  const conflicts = [];
  for (const [key, members] of membership) {
    if (!history.issuedPacks.has(key)) continue;
    const anchors = history.packAnchors.get(key);
    // Sharing never promotes a later member to anchor. A pack with no remaining
    // established association may be left empty, but cannot be repurposed.
    if (!history.presentPacks.has(key) || (members.size && anchors && ![...members].some(member => anchors.has(member)))) {
      conflicts.push(key);
    }
  }
  return conflicts;
}

export function createWorkspaceRevisionHistory(db) {
  const find = db.prepare('SELECT * FROM workspace_configuration_revisions WHERE organisation_id=? AND revision=?');
  const latest = db.prepare('SELECT * FROM workspace_configuration_revisions WHERE organisation_id=? ORDER BY revision DESC LIMIT 1');
  const lineage = db.prepare(`SELECT revision, configuration_json, metadata_json, restored_from
    FROM workspace_configuration_revisions WHERE organisation_id=? AND revision<=? ORDER BY revision`);

  function activityHistory(org, head) {
    const history = {
      issued: new Set(), historical: new Set(), ambiguous: new Set(),
      issuedPacks: new Set(), ambiguousPacks: new Set(), previous: new Map(), packAnchors: new Map(), presentPacks: new Set(),
    };
    for (const row of lineage.iterate(org, head?.revision ?? 0)) {
      const configuration = JSON.parse(row.configuration_json);
      const membership = packMembership(configuration);
      const exactRestore = row.restored_from < row.revision && row.restored_from > 0 &&
        find.get(org, row.restored_from)?.configuration_json === row.configuration_json;
      const now = new Map(configuration.activities.map(item => [item.key, item]));
      for (const item of configuration.activities) {
        const old = history.previous.get(item.key);
        if (history.issued.has(item.key) && !exactRestore && (!old || old.pack_key !== item.pack_key)) history.ambiguous.add(item.key);
        history.issued.add(item.key);
        history.historical.add(item.key);
      }
      if (!exactRestore) {
        for (const key of packConflicts(membership, history)) history.ambiguousPacks.add(key);
      }
      for (const [key, members] of membership) {
        if (members.size && !history.packAnchors.has(key)) history.packAnchors.set(key, members);
        history.issuedPacks.add(key);
        history.historical.add(key);
      }
      history.previous = now;
      history.presentPacks = new Set(membership.keys());
    }
    return history;
  }

  return { find, latest, lineage, activityHistory };
}

export function affectedIdentity(configuration, history, rollback = false) {
  const pack = configuration.packs.find(item => history.ambiguousPacks.has(item.key));
  if (pack) return { kind: 'pack', key: pack.key };
  const activity = configuration.activities.find(item => history.ambiguous.has(item.key));
  if (activity) return { kind: 'activity', key: activity.key };
  const conflict = !rollback && packConflicts(packMembership(configuration), history)[0];
  return conflict ? { kind: 'pack', key: conflict } : null;
}
