import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signOut,
  updateProfile,
  type User,
} from 'firebase/auth';
import { firebaseAuth } from '../lib/firebase';
import { getOrCreateGuestId, setApiTokenProvider } from '../lib/api';

export interface SessionUser {
  uid: string;
  name: string;
  email: string;
  isGuest: boolean;
}

type SessionMode = 'loading' | 'signedOut' | 'guest' | 'firebase';

interface AuthContextValue {
  mode: SessionMode;
  user: SessionUser | null;
  loading: boolean;
  firebaseAvailable: boolean;
  continueAsGuest: () => void;
  signIn: (email: string, password: string) => Promise<void>;
  signUp: (email: string, password: string, name: string) => Promise<void>;
  resetPassword: (email: string) => Promise<void>;
  logout: () => Promise<void>;
}

const MODE_KEY = 'svasthya.mode';
const AuthContext = createContext<AuthContextValue | null>(null);

function fromFirebaseUser(user: User): SessionUser {
  return {
    uid: user.uid,
    name: user.displayName?.trim() || user.email?.split('@')[0] || 'Svasthya user',
    email: user.email ?? '',
    isGuest: false,
  };
}

function guestUser(): SessionUser {
  return {
    uid: getOrCreateGuestId(),
    name: '',
    email: '',
    isGuest: true,
  };
}

function storedGuestMode(): boolean {
  try {
    return localStorage.getItem(MODE_KEY) === 'guest';
  } catch {
    return false;
  }
}

function initialMode(): SessionMode {
  if (firebaseAuth) return 'loading';
  return storedGuestMode() ? 'guest' : 'signedOut';
}

function initialUser(): SessionUser | null {
  if (firebaseAuth) return null;
  if (!storedGuestMode()) return null;
  try {
    return guestUser();
  } catch {
    return null;
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [mode, setMode] = useState<SessionMode>(initialMode);
  const [user, setUser] = useState<SessionUser | null>(initialUser);

  useEffect(() => {
    if (!firebaseAuth) {
      if (localStorage.getItem(MODE_KEY) === 'guest') {
        try {
          setUser(guestUser());
          setMode('guest');
        } catch {
          setMode('signedOut');
        }
      } else {
        setMode('signedOut');
      }
      return;
    }
    const unsubscribe = onAuthStateChanged(firebaseAuth, (firebaseUser) => {
      if (firebaseUser) {
        localStorage.removeItem(MODE_KEY);
        setUser(fromFirebaseUser(firebaseUser));
        setMode('firebase');
        return;
      }
      if (localStorage.getItem(MODE_KEY) === 'guest') {
        try {
          setUser(guestUser());
          setMode('guest');
        } catch {
          setMode('signedOut');
        }
      } else {
        setUser(null);
        setMode('signedOut');
      }
    });
    return unsubscribe;
  }, []);

  useEffect(() => {
    if (mode === 'firebase' && firebaseAuth) {
      const auth = firebaseAuth;
      setApiTokenProvider(async () => {
        const current = auth.currentUser;
        if (!current) return null;
        return current.getIdToken();
      });
    } else {
      setApiTokenProvider(null);
    }
  }, [mode]);

  const continueAsGuest = useCallback(() => {
    try {
      const guest = guestUser();
      localStorage.setItem(MODE_KEY, 'guest');
      setUser(guest);
      setMode('guest');
    } catch {
      throw new Error('Guest mode could not start because browser storage is unavailable.');
    }
  }, []);

  const signIn = useCallback(async (email: string, password: string) => {
    if (!firebaseAuth) throw new Error('Firebase is not configured.');
    const credential = await signInWithEmailAndPassword(firebaseAuth, email.trim(), password);
    localStorage.removeItem(MODE_KEY);
    setUser(fromFirebaseUser(credential.user));
    setMode('firebase');
  }, []);

  const signUp = useCallback(async (email: string, password: string, name: string) => {
    if (!firebaseAuth) throw new Error('Firebase is not configured.');
    const credential = await createUserWithEmailAndPassword(firebaseAuth, email.trim(), password);
    if (name.trim()) {
      await updateProfile(credential.user, { displayName: name.trim() });
    }
    localStorage.removeItem(MODE_KEY);
    setUser({
      ...fromFirebaseUser(credential.user),
      name: name.trim() || fromFirebaseUser(credential.user).name,
    });
    setMode('firebase');
  }, []);

  const resetPassword = useCallback(async (email: string) => {
    if (!firebaseAuth) throw new Error('Firebase is not configured.');
    await sendPasswordResetEmail(firebaseAuth, email.trim());
  }, []);

  const logout = useCallback(async () => {
    if (firebaseAuth?.currentUser) {
      await signOut(firebaseAuth);
    }
    localStorage.removeItem(MODE_KEY);
    setApiTokenProvider(null);
    setUser(null);
    setMode('signedOut');
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      mode,
      user,
      loading: mode === 'loading',
      firebaseAvailable: Boolean(firebaseAuth),
      continueAsGuest,
      signIn,
      signUp,
      resetPassword,
      logout,
    }),
    [mode, user, continueAsGuest, signIn, signUp, resetPassword, logout],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used inside AuthProvider');
  return context;
}
