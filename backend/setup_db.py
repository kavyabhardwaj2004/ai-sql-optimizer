import psycopg2
import sys

def setup_database():
    try:
        # Connect as superuser 'postgres'
        conn = psycopg2.connect(
            host="127.0.0.1",
            port=5432,
            user="postgres",
            password="kavya123",
            dbname="postgres"
        )
        conn.autocommit = True
        cursor = conn.cursor()
        print("Connected to PostgreSQL as 'postgres'...")

        # 1. Create read-only user
        cursor.execute("SELECT 1 FROM pg_roles WHERE rolname = 'query_optimizer_ro';")
        user_exists = cursor.fetchone()
        
        if not user_exists:
            print("Creating read-only user 'query_optimizer_ro'...")
            cursor.execute("CREATE USER query_optimizer_ro WITH PASSWORD 'ro_password_123';")
        else:
            print("Read-only user 'query_optimizer_ro' already exists, updating password...")
            cursor.execute("ALTER USER query_optimizer_ro WITH PASSWORD 'ro_password_123';")

        # Grant general schema access
        cursor.execute("GRANT CONNECT ON DATABASE postgres TO query_optimizer_ro;")
        cursor.execute("GRANT USAGE ON SCHEMA public TO query_optimizer_ro;")

        # 2. Create tables
        print("Creating tables in public schema...")
        
        # Create users table
        cursor.execute("""
            CREATE TABLE IF NOT EXISTS users (
                id SERIAL PRIMARY KEY,
                name VARCHAR(100) NOT NULL,
                email VARCHAR(100) UNIQUE NOT NULL,
                role VARCHAR(50) NOT NULL,
                created_at TIMESTAMP DEFAULT NOW()
            );
        """)

        # Create orders table (Notice: user_id is unindexed!)
        cursor.execute("""
            CREATE TABLE IF NOT EXISTS orders (
                id SERIAL PRIMARY KEY,
                user_id INT NOT NULL,
                amount DECIMAL(10,2) NOT NULL,
                status VARCHAR(50) NOT NULL,
                created_at TIMESTAMP DEFAULT NOW()
            );
        """)

        # Create patterns table
        cursor.execute("""
            CREATE TABLE IF NOT EXISTS patterns (
                id SERIAL PRIMARY KEY,
                fingerprint VARCHAR(255) UNIQUE NOT NULL,
                issue_type VARCHAR(100) NOT NULL,
                fix TEXT NOT NULL,
                query TEXT NOT NULL,
                created_at TIMESTAMP DEFAULT NOW()
            );
        """)

        # 3. Grant SELECT privileges on tables to the read-only user
        cursor.execute("GRANT SELECT ON ALL TABLES IN SCHEMA public TO query_optimizer_ro;")
        # Ensure future tables also grant select to the read-only user
        cursor.execute("ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT ON TABLES TO query_optimizer_ro;")
        
        # Give read-only user rights to EXPLAIN queries
        print("Granted read-only permissions to 'query_optimizer_ro'...")

        # 4. Check if data exists, seed if empty
        cursor.execute("SELECT COUNT(*) FROM users;")
        user_count = cursor.fetchone()[0]
        
        if user_count == 0:
            print("Seeding 'users' table with 10,000 rows...")
            cursor.execute("""
                INSERT INTO users (name, email, role, created_at)
                SELECT
                    'User ' || i,
                    'user' || i || '@example.com',
                    CASE 
                        WHEN i % 100 = 0 THEN 'admin' 
                        WHEN i % 10 = 0 THEN 'manager' 
                        ELSE 'customer' 
                    END,
                    NOW() - (i || ' minutes')::INTERVAL
                FROM generate_series(1, 10000) AS i
                ON CONFLICT (email) DO NOTHING;
            """)
            print("Seeding 'users' complete.")
        else:
            print(f"'users' table already contains {user_count} records.")

        cursor.execute("SELECT COUNT(*) FROM orders;")
        order_count = cursor.fetchone()[0]
        
        if order_count == 0:
            print("Seeding 'orders' table with 50,000 rows...")
            cursor.execute("""
                INSERT INTO orders (user_id, amount, status, created_at)
                SELECT
                    (random() * 9999)::int + 1,
                    (random() * 500)::decimal(10,2) + 5,
                    CASE 
                        WHEN i % 5 = 0 THEN 'PENDING' 
                        WHEN i % 8 = 0 THEN 'REFUNDED' 
                        ELSE 'COMPLETED' 
                    END,
                    NOW() - (i || ' seconds')::INTERVAL
                FROM generate_series(1, 50000) AS i;
            """)
            print("Seeding 'orders' complete.")
        else:
            print(f"'orders' table already contains {order_count} records.")

        print("Database setup and seeding completed successfully!")
        cursor.close()
        conn.close()
    except Exception as e:
        print(f"ERROR setting up database: {e}")
        sys.exit(1)

if __name__ == "__main__":
    setup_database()
