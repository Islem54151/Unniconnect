import connectToDatabase from './mongodb';
import { Notification, NotificationGravite, NotificationType } from '@/models/Notification';

export interface NotificationDTO {
  id: string;
  type: NotificationType;
  gravite: NotificationGravite;
  titre: string;
  message: string;
  lien: string;
  lu: boolean;
  createdAt: string;
}

export async function getNotificationsForUser(
  userId: string,
  options: { limit?: number; onlyUnread?: boolean; types?: NotificationType[] } = {}
): Promise<{ items: NotificationDTO[]; unreadCount: number }> {
  await connectToDatabase();
  const { limit = 20, onlyUnread = false, types } = options;

  const filter: Record<string, unknown> = { destinataire: userId };
  if (onlyUnread) filter.lu = false;
  if (types) filter.type = { $in: types };

  const [docs, unreadCount] = await Promise.all([
    Notification.find(filter).sort({ createdAt: -1 }).limit(limit).lean(),
    Notification.countDocuments({ destinataire: userId, lu: false }),
  ]);

  return {
    unreadCount,
    items: docs.map((d) => ({
      id: String(d._id),
      type: d.type,
      gravite: d.gravite,
      titre: d.titre,
      message: d.message,
      lien: d.lien || '',
      lu: d.lu,
      createdAt: new Date(d.createdAt).toISOString(),
    })),
  };
}
