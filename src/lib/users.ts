export type AdminUser = {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  phone: string | null;
  kind: 'customer' | 'staff';
  accountType: string;
  status: 'pending_email' | 'active' | 'disabled';
  professionalVerification?: string | null;
  createdAt?: string;
  lastLoginAt?: string | null;
};
