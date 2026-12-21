import 'dotenv/config';
import mongoose from 'mongoose';
import User from '../backend/modules/identity/user.model.js';

const email = String(process.argv[2] || '').trim().toLowerCase();
const bootstrapKey = process.env.ARTVERSE_BOOTSTRAP_KEY;

const LOCK_ID = 'initial_super_administrator';

async function main() {
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new Error(
      'Usage: npm run provision:super-admin -- admin@example.com'
    );
  }

  if (!bootstrapKey || bootstrapKey.length < 32) {
    throw new Error(
      'ARTVERSE_BOOTSTRAP_KEY is missing or shorter than 32 characters.'
    );
  }

  if (!process.env.MONGODB_URI) {
    throw new Error('MONGODB_URI is missing.');
  }

  await mongoose.connect(process.env.MONGODB_URI);

  const controls = mongoose.connection.db.collection(
    'artverse_security_controls'
  );

  const existingSuperAdmin = await User.exists({
    roles: 'super_administrator'
  });

  if (existingSuperAdmin) {
    throw new Error('A super-administrator already exists. Provisioning refused.');
  }

  const existingLock = await controls.findOne({ _id: LOCK_ID });

  if (existingLock) {
    throw new Error(
      'Initial provisioning is locked. Manual security review required.'
    );
  }

  // Unique _id prevents concurrent provisioning attempts.
  await controls.insertOne({
    _id: LOCK_ID,
    state: 'provisioning',
    createdAt: new Date()
  });

  let promoted = false;

  try {
    const result = await User.updateOne(
      {
        email,
        status: 'active',
        roles: { $ne: 'super_administrator' }
      },
      {
        $addToSet: {
          roles: 'super_administrator'
        }
      }
    );

    if (result.modifiedCount !== 1) {
      throw new Error(
        'No active eligible user was promoted. Check the email and account status.'
      );
    }

    promoted = true;

    await controls.updateOne(
      { _id: LOCK_ID },
      {
        $set: {
          state: 'locked',
          completedAt: new Date(),
          provisionedAccount: email
        }
      }
    );

    console.log('');
    console.log('PASS: Initial Super Administrator created.');
    console.log('PASS: Existing account preserved.');
    console.log('PASS: Super Administrator role assigned.');
    console.log('PASS: Initial provisioning permanently locked.');
  } catch (error) {
    if (!promoted) {
      await controls.deleteOne({ _id: LOCK_ID });
    }

    throw error;
  }
}

main()
  .catch(error => {
    console.error('');
    console.error('PROVISIONING FAILED:', error.message);
    process.exitCode = 1;
  })
  .finally(async () => {
    await mongoose.disconnect().catch(() => {});
  });
