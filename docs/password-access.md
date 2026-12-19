# Player password access

Players sign up with a name, email, phone and password. Aadhaar is optional during signup and can be added later from the passport. Sign-in uses email/phone and the existing password. GitHub and contact-delivery provider accounts are not required for this path.

Public signup offers ATHLETE, ORGANIZER and SCOUT. New organizer/scout accounts remain unverified, see an approval-pending workspace, and cannot use privileged tools until administrator approval. Administrator signup remains invitation restricted. Password fields include accessible Show/Hide controls. Passwords use the existing salted scrypt hash and production pepper; existing passwords and passport IDs are preserved. Login/signup rate limiting is enforced. An email or phone entered during signup is not proof of contact ownership.

Aadhaar is a protected duplicate-passport identifier, not a password or a verified government assertion. Raw numbers are not persisted. New production identity records remain UNVERIFIED pending review. Official DigiLocker verification remains unfinished. Production signup cannot recover an old account from matching Aadhaar/contact details, and a legacy account without a password hash cannot be claimed by choosing a new password.

Optional existing Supabase identity proofs are validated when supplied; they are not a prerequisite for public athlete password signup/login. PostgreSQL remains hosted by Supabase; normal authentication no longer depends on Supabase Auth or GitHub.

Deploy the backend before the frontend. No new API key, environment flag or database migration is required for this restoration. The GitHub provider can remain configured, but the player UI uses the password forms.
