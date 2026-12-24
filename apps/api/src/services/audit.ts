import { auditLog, type Db } from "@dispatch/db";

export interface AuditEntry {
  actorUserId?: string | null;
  actorLabel: string;
  action: string;
  targetType?: string;
  targetId?: string;
  details?: Record<string, unknown>;
}

/** Schreibt einen Eintrag ins Audit-Log. Das Log wird nie automatisch gelöscht. */
export async function audit(db: Db, e: AuditEntry): Promise<void> {
  await db.insert(auditLog).values({
    actorUserId: e.actorUserId ?? null,
    actorLabel: e.actorLabel,
    action: e.action,
    targetType: e.targetType ?? null,
    targetId: e.targetId ?? null,
    details: e.details ?? {}
  });
}
