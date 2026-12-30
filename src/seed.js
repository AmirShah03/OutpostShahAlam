const User = require('./models/User');
const Product = require('./models/Product');
const ProductSize = require('./models/ProductSize');
const LoyaltyPoint = require('./models/LoyaltyPoint');
const { sequelize } = require('./config/database');

const defaultUsers = [
  { email: 'staff@outpost.com', full_name: 'Staff Account', password: 'staff123', role: 'staff' },
  { email: 'manager@outpost.com', full_name: 'Manager', password: 'password123', role: 'manager' },
  { email: 'customer@outpost.com', full_name: 'Customer', password: 'password123', role: 'customer' }
];

const products = {
  Uniform: [
    'Corporate Blazer','Office Shirt','Formal Trousers','Professional Skirt','Executive Vest',
    'Uniform Polo Shirt','Service Apron','Lab Coat','Security Guard Uniform','Hospitality Waistcoat'
  ],
  Accessories: [
    'Leather Belt','Name Tag','Tie Clip','Epaulettes','Cap',
    'Badge Holder','Sash','Gloves','Scarf','Armband'
  ],
  Boots: [
    'Combat Boots','Safety Boots','Chelsea Boots','Ankle Boots','Work Boots',
    'Hiking Boots','Rain Boots','Desert Boots','Motorcycle Boots','Winter Boots'
  ],
  Tshirt: [
    'Classic Cotton T-Shirt','Dry Fit Tee','V-Neck T-Shirt','Polo T-Shirt','Long Sleeve Tee',
    'Graphic Print T-Shirt','Henley T-Shirt','Ringer T-Shirt','Pocket T-Shirt','Raglan T-Shirt'
  ]
};

const sizes = ['S','M','L','XL'];
const colors = { Uniform: '#2c3e50', Accessories: '#8e44ad', Boots: '#4a3728', Tshirt: '#e74c3c' };
const basePrices = { Uniform: 89.90, Accessories: 29.90, Boots: 159.90, Tshirt: 39.90 };

async function seedDatabase() {
  const userCount = await User.count();
  if (userCount > 0) {
    console.log(`✅ Database already has ${userCount} users — skipping user seed`);
  } else {
    console.log('📦 Seeding default users...');
    for (const u of defaultUsers) {
      await User.create({
        email: u.email,
        password_hash: u.password,
        full_name: u.full_name,
        role: u.role,
        is_active: true
      });
      console.log(`  ✓ ${u.email} (${u.role})`);
    }
  }

  // Every user needs a loyalty wallet (older accounts may not have one)
  const [usersWithoutPoints] = await sequelize.query(`
    SELECT u.id FROM users u
    LEFT JOIN loyalty_points lp ON lp.user_id = u.id
    WHERE lp.id IS NULL
  `);
  for (const user of usersWithoutPoints) {
    await LoyaltyPoint.findOrCreate({
      where: { user_id: user.id },
      defaults: { balance: 0, total_earned: 0, total_used: 0 }
    });
  }

  const productCount = await Product.count();
  if (productCount > 0) {
    console.log(`✅ Database already has ${productCount} products — skipping product seed`);
  } else {
    console.log('📦 Seeding products...');
    for (const cat in products) {
      const names = products[cat];
      for (let i = 0; i < names.length; i++) {
        const price = basePrices[cat] + i * 5;
        const product = await Product.create({
          name: names[i],
          description: `Premium ${cat.toLowerCase()} item — ${names[i]}. Made from high-quality materials for lasting comfort and durability.`,
          price,
          category: cat,
          color: colors[cat],
          stock_quantity: 80,
          is_active: true
        });
        for (const size of sizes) {
          await ProductSize.create({
            product_id: product.id,
            size,
            stock_quantity: 20,
            price_adjustment: 0
          });
        }
      }
      console.log(`  ✓ ${cat} (10 items)`);
    }
    console.log('✅ Product seed complete — 40 products with S/M/L/XL sizes');
  }
}

module.exports = { seedDatabase };
