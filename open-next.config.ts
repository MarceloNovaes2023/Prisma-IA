// Config do OpenNext para a Prisma IA no Cloudflare Workers.
// Cache incremental no KV (grátis no plano do Workers): não usa R2,
// então o deploy não precisa de bucket nem de habilitar o R2 na conta.
import { defineCloudflareConfig } from "@opennextjs/cloudflare";
import kv from "@opennextjs/cloudflare/overrides/incremental-cache/kv-incremental-cache";
import queue from "@opennextjs/cloudflare/overrides/queue/do-queue";
import tags from "@opennextjs/cloudflare/overrides/tag-cache/do-sharded-tag-cache";
const user: Record<string, any> = {};
const managed = defineCloudflareConfig({incrementalCache:kv,queue,tagCache:tags({baseShardSize:4})});
export default {...user,...managed,default:{...user.default,...managed.default},cloudflare:{...user.cloudflare,...managed.cloudflare}};
