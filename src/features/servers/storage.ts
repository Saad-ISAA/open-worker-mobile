import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';

import { ServerStore, type KeyValueStorage, type SecretStorage } from './server-store';

const secureOptions: SecureStore.SecureStoreOptions = {
  // Readable after the first unlock, so a background refresh can still authenticate;
  // never migrated to another device through a backup.
  keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY,
};

export const secureSecrets: SecretStorage = {
  get: (key) => SecureStore.getItemAsync(key, secureOptions),
  set: (key, value) => SecureStore.setItemAsync(key, value, secureOptions),
  delete: (key) => SecureStore.deleteItemAsync(key, secureOptions),
};

export const asyncKeyValue: KeyValueStorage = AsyncStorage;

/** The app-wide store of saved servers. */
export const serverStore = new ServerStore(asyncKeyValue, secureSecrets);
