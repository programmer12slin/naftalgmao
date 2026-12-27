import { getPool, q } from '../db';
import type { ApiRequest } from '../http';
import type { GmaoUserRow } from '../helpers';

export async function handleStations(
  _req: ApiRequest,
  _user: GmaoUserRow
): Promise<Record<string, unknown>> {
  const pool = getPool();

  const stations = await q<{
    id: number;
    code: string;
    nom: string;
    district: string;
  }>(pool, 'SELECT id, code, nom, district FROM stations ORDER BY code ASC');

  const services = await q<{
    id: number;
    nom: string;
    description: string | null;
  }>(pool, 'SELECT id, nom, description FROM services_maintenance ORDER BY id ASC');

  return {
    success: true,
    stations: stations.map((station) => ({
      id: Number(station.id),
      code: String(station.code),
      name: String(station.nom),
      district: String(station.district ?? ''),
      active: 1,
      total: 0,
    })),
    services: services.map((service) => ({
      id: Number(service.id),
      nom: String(service.nom),
      description: service.description !== null ? String(service.description) : null,
    })),
  };
}
