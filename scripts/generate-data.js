const { S3Client, PutObjectCommand } = require("@aws-sdk/client-s3");
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

// Use the standard AWS region provider chain, including AWS_REGION and ~/.aws/config.
const s3Client = new S3Client({});

const args = process.argv.slice(2);
if (args.length === 0) {
    console.error("Usage: node scripts/generate-data.js <bucket-name>");
    process.exit(1);
}

const bucketName = args[0];

const products = ["laptop", "phone", "headphones", "keyboard", "monitor", "mouse", "tablet", "charger"];
const statuses = ["completed", "COMPLETED", "Pending", "pending", "SHIPPED", "cancelled", "Cancelled", "DONE", "complete"];
const dateFormats = (d) => [
    d.toISOString().split('T')[0],
    `${(d.getMonth()+1).toString().padStart(2, '0')}/${d.getDate().toString().padStart(2, '0')}/${d.getFullYear()}`,
    `${d.toLocaleString('default', { month: 'long' })} ${d.getDate()}, ${d.getFullYear()}`
];

function generateRandomOrders(count) {
    const orders = [];
    for (let i = 0; i < count; i++) {
        const date = new Date(2024, Math.floor(Math.random() * 6), Math.floor(Math.random() * 28) + 1);

        let order = {
            order_id: `ORD-GEN-${crypto.randomBytes(3).toString('hex').toUpperCase()}`,
            customer_id: `CUST-${Math.floor(Math.random() * 1000) + 200}`,
            product: products[Math.floor(Math.random() * products.length)],
            amount: (Math.random() * 1500 + 10).toFixed(2),
            status: statuses[Math.floor(Math.random() * statuses.length)],
            order_date: dateFormats(date)[Math.floor(Math.random() * 3)]
        };

        // Inject some intentional dirty data randomly
        const rand = Math.random();
        if (rand < 0.05) {
            order.order_id = null; // null order id
        } else if (rand < 0.1) {
            order.amount = "invalid_num"; // bad amount
        } else if (rand < 0.15) {
            order.amount = `"${order.amount}"`; // string amount
        } else if (rand < 0.2) {
            order.customer_id = null;
        }

        orders.push(order);
    }
    return orders;
}

async function run() {
    try {
        console.log("Reading base sample data...");
        const baseDataPath = path.join(__dirname, '..', 'sample-data', 'orders.json');
        const baseData = JSON.parse(fs.readFileSync(baseDataPath, 'utf8'));

        console.log("Generating additional 50 random orders...");
        const additionalOrders = generateRandomOrders(50);

        const combinedData = [...baseData, ...additionalOrders];

        // Let's add a few duplicate records from the generated data to simulate duplication
        if (additionalOrders.length > 5) {
             combinedData.push(additionalOrders[0]);
             combinedData.push(additionalOrders[1]);
        }

        const fileContent = JSON.stringify(combinedData, null, 2);
        const fileName = `orders_${Date.now()}.json`;

        console.log(`Uploading ${combinedData.length} records to s3://${bucketName}/${fileName}...`);

        const command = new PutObjectCommand({
            Bucket: bucketName,
            Key: fileName,
            Body: fileContent,
            ContentType: 'application/json'
        });

        await s3Client.send(command);
        console.log("Upload complete!");

    } catch (error) {
        console.error("Error occurred:", error);
    }
}

run();
