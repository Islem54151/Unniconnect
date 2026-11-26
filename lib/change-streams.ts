import mongoose from 'mongoose';
import connectToDatabase from './mongodb';

let supported: boolean | null = null;

/** Change streams need a replica set or a sharded cluster; a standalone server does not support them. */
export async function changeStreamsSupported(): Promise<boolean> {
  if (supported !== null) return supported;
  await connectToDatabase();
  try {
    const hello = await mongoose.connection.db!.admin().command({ hello: 1 });
    supported = Boolean(hello.setName) || hello.msg === 'isdbgrid';
  } catch {
    supported = false;
  }
  return supported;
}
