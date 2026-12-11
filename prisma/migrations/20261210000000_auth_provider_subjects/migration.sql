ALTER TABLE "User" ALTER COLUMN "authUserId" TYPE TEXT USING "authUserId"::text;
ALTER TABLE "CustomerProfile" ALTER COLUMN "authUserId" TYPE TEXT USING "authUserId"::text;
ALTER TABLE "SignupIntent" ALTER COLUMN "authUserId" TYPE TEXT USING "authUserId"::text;
ALTER TABLE "TeamInvitation" ALTER COLUMN "authUserId" TYPE TEXT USING "authUserId"::text;
