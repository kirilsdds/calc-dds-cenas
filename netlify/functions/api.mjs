import {
    createGroup,
    createMaterial,
    deleteGroup,
    deleteMaterial,
    getGroup,
    getMaterial,
    listGroups,
    listMaterials,
    updateGroup,
    updateMaterial
} from '../lib/store.mjs';

function json(data, status = 200) {
    return new Response(JSON.stringify(data), {
        status,
        headers: {
            'Content-Type': 'application/json; charset=utf-8'
        }
    });
}

async function readJson(req) {
    try {
        return await req.json();
    } catch {
        return {};
    }
}

function resolveApiPath(req) {
    const url = new URL(req.url);
    let path = url.pathname;

    if (path.startsWith('/api/') || path === '/api') {
        return path;
    }

    const fnPrefix = '/.netlify/functions/api';
    if (path === fnPrefix || path.startsWith(`${fnPrefix}/`)) {
        const rest = path.slice(fnPrefix.length);
        return `/api${rest || ''}`;
    }

    return path;
}

export default async function handler(req) {
    const path = resolveApiPath(req);
    const method = req.method.toUpperCase();

    try {
        if (path === '/api/materials/reset' && method === 'POST') {
            return json({
                error: 'Noklusējuma atjaunošana ir atspējota. Cenas tiek saglabātas DB.'
            }, 403);
        }

        if (path === '/api/materials' && method === 'GET') {
            return json(await listMaterials());
        }

        if (path === '/api/materials' && method === 'POST') {
            const payload = await readJson(req);
            if (!(payload.name || '').trim()) {
                return json({ error: 'Name is required' }, 400);
            }
            const material = await createMaterial(payload);
            return json(material, 201);
        }

        const materialMatch = path.match(/^\/api\/materials\/([^/]+)$/);
        if (materialMatch) {
            const materialId = decodeURIComponent(materialMatch[1]);

            if (method === 'GET') {
                const material = await getMaterial(materialId);
                if (!material) return json({ error: 'Material not found' }, 404);
                return json(material);
            }

            if (method === 'PUT') {
                const payload = await readJson(req);
                const material = await updateMaterial(materialId, payload);
                if (!material) return json({ error: 'Material not found' }, 404);
                return json(material);
            }

            if (method === 'DELETE') {
                const deleted = await deleteMaterial(materialId);
                if (!deleted) return json({ error: 'Material not found' }, 404);
                return json({ ok: true });
            }
        }

        if (path === '/api/groups' && method === 'GET') {
            return json(await listGroups());
        }

        if (path === '/api/groups' && method === 'POST') {
            const payload = await readJson(req);
            try {
                const group = await createGroup(payload);
                return json(group, 201);
            } catch (error) {
                return json({ error: error.message }, 400);
            }
        }

        const groupMatch = path.match(/^\/api\/groups\/([^/]+)$/);
        if (groupMatch) {
            const groupId = decodeURIComponent(groupMatch[1]);

            if (method === 'GET') {
                const group = await getGroup(groupId);
                if (!group) return json({ error: 'Group not found' }, 404);
                return json(group);
            }

            if (method === 'PUT') {
                const payload = await readJson(req);
                try {
                    const group = await updateGroup(groupId, payload);
                    if (!group) return json({ error: 'Group not found' }, 404);
                    return json(group);
                } catch (error) {
                    return json({ error: error.message }, 400);
                }
            }

            if (method === 'DELETE') {
                const deleted = await deleteGroup(groupId);
                if (!deleted) return json({ error: 'Group not found' }, 404);
                return json({ ok: true });
            }
        }

        return json({ error: 'Not found' }, 404);
    } catch (error) {
        console.error(error);
        return json({ error: 'Internal server error' }, 500);
    }
}
