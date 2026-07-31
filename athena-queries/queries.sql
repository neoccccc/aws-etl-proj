-- 1. Basic SELECT to verify data loaded
-- Check a sample of the processed orders
SELECT *
FROM etl_database.orders
LIMIT 10;

-- 2. Count total orders and group by status
-- Verify that statuses have been standardized (e.g., only 'completed', 'pending', etc. in lowercase)
SELECT
    status,
    COUNT(*) as order_count
FROM etl_database.orders
GROUP BY status
ORDER BY order_count DESC;

-- 3. Revenue aggregation by product
-- Calculate total and average revenue per product category
SELECT
    product,
    COUNT(*) as total_orders,
    SUM(amount) as total_revenue,
    AVG(amount) as avg_order_value
FROM etl_database.orders
WHERE status = 'completed'
GROUP BY product
ORDER BY total_revenue DESC;

-- 4. Daily order trends
-- Track the volume and revenue of orders over time
SELECT
    order_date,
    COUNT(*) as daily_orders,
    SUM(amount) as daily_revenue
FROM etl_database.orders
GROUP BY order_date
ORDER BY order_date;

-- 5. Data quality check
-- Check the average data quality score and confirm no nulls in critical fields
SELECT
    AVG(data_quality_score) as avg_dq_score,
    COUNT(CASE WHEN order_id IS NULL THEN 1 END) as null_order_ids,
    COUNT(CASE WHEN amount IS NULL THEN 1 END) as null_amounts
FROM etl_database.orders;

-- 6. Top customers by revenue
-- Identify highest spending customers based on completed orders
SELECT
    customer_id,
    COUNT(*) as total_purchases,
    SUM(amount) as total_spent
FROM etl_database.orders
WHERE status = 'completed' AND customer_id IS NOT NULL
GROUP BY customer_id
ORDER BY total_spent DESC
LIMIT 10;
