'use server';

import { revalidatePath } from 'next/cache';
import connectToDatabase from '@/lib/mongodb';
import { requireAuth } from '@/lib/auth';
import { Notification } from '@/models/Notification';
import { getNotificationsForUser } from '@/lib/notifications';

export async function getMyNotificationsAction() {
  const session = await requireAuth();
  return getNotificationsForUser(session.id, { limit: 20 });
}

export async function markNotificationReadAction(id: string) {
  const session = await requireAuth();
  await connectToDatabase();
  // Scoped to the current user so nobody can touch someone else's notifications.
  await Notification.updateOne({ _id: id, destinataire: session.id }, { $set: { lu: true } });
  revalidatePath(`/${session.role}`);
  return { success: true };
}

export async function markAllNotificationsReadAction() {
  const session = await requireAuth();
  await connectToDatabase();
  await Notification.updateMany({ destinataire: session.id, lu: false }, { $set: { lu: true } });
  revalidatePath(`/${session.role}`);
  return { success: true };
}
