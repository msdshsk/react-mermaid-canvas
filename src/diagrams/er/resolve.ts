import type { ErAttribute, ErCardinality, ErEntity, ErRelationship } from './model';

const PK_SIDE: ReadonlySet<ErCardinality> = new Set(['one', 'zero-or-one']);

/**
 * Infer which attributes take part in each relationship. Order of precedence:
 *   1. `%% @ref` (already applied; never overwritten)
 *   2. Laravel-style label `<fkEntity>_<column>_foreign`
 *   3. Loose label `<fkEntity>_<column>`
 *   4. Naming: `<pkEntity>_<pkColumn>` or `<pkEntity>_id` on the FK side
 *   5. The only FK attribute, then the first FK attribute
 */
export function resolveAttributeRefs(entities: readonly ErEntity[], relationships: ErRelationship[]): void {
  const byName = new Map(entities.map((e) => [e.name, e]));
  for (const rel of relationships) {
    if (rel.fromAttribute && rel.toAttribute) continue;
    const from = byName.get(rel.from);
    const to = byName.get(rel.to);
    if (!from || !to) continue;

    const fromIsPk = PK_SIDE.has(rel.fromCardinality);
    const toIsPk = PK_SIDE.has(rel.toCardinality);
    const pkOnFrom = fromIsPk || !toIsPk;
    const pkEntity = pkOnFrom ? from : to;
    const fkEntity = pkOnFrom ? to : from;

    const pk = pkEntity.attributes.find((a) => a.keys.includes('PK'));
    const fk = inferFk(rel, fkEntity, pkEntity, pk?.name);
    if (!pk || !fk) continue;

    if (pkOnFrom) {
      rel.fromAttribute ??= pk.name;
      rel.toAttribute ??= fk.name;
    } else {
      rel.fromAttribute ??= fk.name;
      rel.toAttribute ??= pk.name;
    }
  }
}

function inferFk(
  rel: ErRelationship,
  fkEntity: ErEntity,
  pkEntity: ErEntity,
  pkName: string | undefined,
): ErAttribute | undefined {
  const fks = fkEntity.attributes.filter((a) => a.keys.includes('FK'));
  if (fks.length === 0) return guessByNaming(fkEntity.attributes, pkEntity.name, pkName);
  if (fks.length === 1) return fks[0];

  if (rel.label) {
    const prefix = `${fkEntity.name}_`;
    const suffix = '_foreign';
    if (rel.label.startsWith(prefix) && rel.label.endsWith(suffix)) {
      const col = fks.find((a) => a.name === rel.label!.slice(prefix.length, rel.label!.length - suffix.length));
      if (col) return col;
    }
    if (rel.label.startsWith(prefix)) {
      const col = fks.find((a) => a.name === rel.label!.slice(prefix.length));
      if (col) return col;
    }
  }
  return guessByNaming(fks, pkEntity.name, pkName) ?? fks[0];
}

function guessByNaming(candidates: ErAttribute[], pkEntity: string, pkName: string | undefined): ErAttribute | undefined {
  const entity = pkEntity.toLowerCase();
  const col = pkName?.toLowerCase() ?? 'id';
  return (
    candidates.find((a) => a.name.toLowerCase() === `${entity}_${col}`) ??
    candidates.find((a) => a.name.toLowerCase() === `${entity}_id`) ??
    candidates.find(
      (a) => a.name.toLowerCase().includes(entity) && (a.keys.includes('FK') || a.name.toLowerCase().endsWith('_id')),
    )
  );
}
