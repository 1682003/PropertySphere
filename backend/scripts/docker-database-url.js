require("dotenv").config({ path: "backend/.env" });

if (!process.env.DATABASE_URL) {
  console.error("DATABASE_URL is missing from backend/.env");
  process.exit(2);
}

const databaseUrl = new URL(process.env.DATABASE_URL);

databaseUrl.hostname = "propertiesphere-postgres";
databaseUrl.port = "5432";

process.stdout.write(databaseUrl.toString());