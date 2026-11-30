import express from "express";
import mongoose from "mongoose";
import cors from "cors";
import dotenv from "dotenv";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";

dotenv.config();
const app = express();
const clientOrigin = process.env.CLIENT_URL || "http://localhost:5173";
app.use(cors({ origin: /^https?:\/\//i.test(clientOrigin) ? clientOrigin : `https://${clientOrigin}` }));
app.use(express.json());
app.use((req, res, next) => {
  if (req.body === undefined) req.body = {};
  if (req.body === null || typeof req.body !== "object" || Array.isArray(req.body))
    return res.status(400).json({ message: "Request body must be a JSON object." });
  next();
});

const asyncHandler = handler => (req, res, next) => {
  Promise.resolve(handler(req, res, next)).catch(next);
};

const userSchema = new mongoose.Schema({
  name: { type: String, required: true },
  email: { type: String, required: true, unique: true, lowercase: true },
  passwordHash: { type: String, required: true },
  role: { type: String, enum: ["customer", "seller"], default: "customer" },
  phone: String,
  address: String
}, { timestamps: true });

const restaurantSchema = new mongoose.Schema({
  name: { type: String, required: true },
  cuisine: String,
  deliveryMinutes: { type: Number, default: 30 },
  rating: { type: Number, default: 4.5 },
  image: String,
  menu: [{ name: String, description: String, price: Number, discount: { type: Number, default: 0 }, image: String, isVeg: Boolean }]
}, { timestamps: true });

const orderSchema = new mongoose.Schema({
  user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  items: [{ restaurantId: String, restaurantName: String, name: String, price: Number, quantity: Number }],
  total: { type: Number, required: true },
  deliveryAddress: { type: String, required: true },
  paymentMethod: { type: String, enum: ["COD", "ONLINE_DEMO"], required: true },
  paymentStatus: { type: String, default: "pending" },
  status: { type: String, default: "Placed" },
  deliveredAt: Date
}, { timestamps: true });

const reviewSchema = new mongoose.Schema({
  user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  restaurant: { type: mongoose.Schema.Types.ObjectId, ref: "Restaurant", required: true },
  rating: { type: Number, min: 1, max: 5, required: true },
  comment: { type: String, required: true, maxlength: 500 }
}, { timestamps: true });

const messageSchema = new mongoose.Schema({
  user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  subject: { type: String, required: true, maxlength: 100 },
  message: { type: String, required: true, maxlength: 1000 },
  status: { type: String, enum: ["Open", "Answered"], default: "Open" }
}, { timestamps: true });

const User = mongoose.model("User", userSchema);
const Restaurant = mongoose.model("Restaurant", restaurantSchema);
const Order = mongoose.model("Order", orderSchema);
const Review = mongoose.model("Review", reviewSchema);
const Message = mongoose.model("Message", messageSchema);

function auth(req, res, next) {
  const token = (req.headers.authorization || "").replace(/^Bearer\s+/i, "");
  if (!token) return res.status(401).json({ message: "Please log in first." });
  try {
    req.userId = jwt.verify(token, process.env.JWT_SECRET).id;
    next();
  } catch {
    return res.status(401).json({ message: "Session expired. Please log in again." });
  }
}
function safeUser(user) {
  return { id: user._id, name: user.name, email: user.email, role: user.role || "customer", phone: user.phone || "", address: user.address || "" };
}
function sellerOnly(req, res, next) {
  User.findById(req.userId).then(user => {
    if (!user || user.role !== "seller") return res.status(403).json({ message: "Seller access only." });
    req.seller = user;
    next();
  }).catch(next);
}

app.get("/api/health", (_req, res) => res.json({ ok: true, app: "QuickBite API" }));

app.post("/api/auth/register", asyncHandler(async (req, res) => {
  const { name, email, password } = req.body;
  const normalizedEmail = typeof email === "string" ? email.trim().toLowerCase() : "";
  if (typeof name !== "string" || !name.trim() || !normalizedEmail ||
    typeof password !== "string" || password.length < 8)
    return res.status(400).json({ message: "Name, email and password (8+ characters) are required." });
  if (await User.findOne({ email: normalizedEmail })) return res.status(409).json({ message: "Email is already registered." });
  const user = await User.create({ name: name.trim(), email: normalizedEmail, passwordHash: await bcrypt.hash(password, 12) });
  const token = jwt.sign({ id: user._id }, process.env.JWT_SECRET, { expiresIn: "7d" });
  res.status(201).json({ token, user: safeUser(user) });
}));

app.post("/api/auth/login", asyncHandler(async (req, res) => {
  const email = typeof req.body.email === "string" ? req.body.email.trim().toLowerCase() : "";
  const user = await User.findOne({ email });
  const password = typeof req.body.password === "string" ? req.body.password : "";
  if (!user || !(await bcrypt.compare(password, user.passwordHash)))
    return res.status(401).json({ message: "Invalid email or password." });
  const token = jwt.sign({ id: user._id }, process.env.JWT_SECRET, { expiresIn: "7d" });
  res.json({ token, user: safeUser(user) });
}));

app.get("/api/profile", auth, asyncHandler(async (req, res) => {
  const user = await User.findById(req.userId);
  if (!user) return res.status(404).json({ message: "User not found." });
  res.json(safeUser(user));
}));
app.patch("/api/profile", auth, asyncHandler(async (req, res) => {
  const updates = {};
  if (req.body.name !== undefined) {
    if (typeof req.body.name !== "string" || !req.body.name.trim())
      return res.status(400).json({ message: "Name cannot be empty." });
    updates.name = req.body.name.trim();
  }
  for (const field of ["phone", "address"]) {
    if (req.body[field] !== undefined) {
      if (typeof req.body[field] !== "string")
        return res.status(400).json({ message: `${field} must be a string.` });
      updates[field] = req.body[field].trim();
    }
  }
  const user = await User.findByIdAndUpdate(req.userId, { $set: updates }, { new: true, runValidators: true });
  if (!user) return res.status(404).json({ message: "User not found." });
  res.json(safeUser(user));
}));

app.get("/api/restaurants", asyncHandler(async (_req, res) => {
  res.json(await Restaurant.find().select("name cuisine deliveryMinutes rating image menu"));
}));
app.get("/api/restaurants/:id", asyncHandler(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({ message: "Invalid restaurant ID." });
  const restaurant = await Restaurant.findById(req.params.id);
  if (!restaurant) return res.status(404).json({ message: "Restaurant not found." });
  res.json(restaurant);
}));
app.patch("/api/seller/menu", auth, sellerOnly, asyncHandler(async (req, res) => {
  const { restaurantId, itemName, price, discount } = req.body;
  if (!mongoose.isValidObjectId(restaurantId) || typeof itemName !== "string")
    return res.status(400).json({ message: "Choose a valid restaurant and menu item." });
  const restaurant = await Restaurant.findById(restaurantId);
  if (!restaurant) return res.status(404).json({ message: "Restaurant not found." });
  const item = restaurant.menu.find(entry => entry.name === itemName);
  if (!item) return res.status(404).json({ message: "Menu item not found." });
  if (price !== undefined && (!Number.isFinite(Number(price)) || Number(price) < 1)) return res.status(400).json({ message: "Price must be greater than zero." });
  if (discount !== undefined && (!Number.isFinite(Number(discount)) || Number(discount) < 0 || Number(discount) > 90)) return res.status(400).json({ message: "Discount must be between 0 and 90%." });
  if (price !== undefined) item.price = Number(price);
  if (discount !== undefined) item.discount = Number(discount);
  await restaurant.save();
  res.json(restaurant);
}));
app.post("/api/seller/menu", auth, sellerOnly, asyncHandler(async (req, res) => {
  const { restaurantId, name, description, price, discount = 0, isVeg = true } = req.body;
  if (!mongoose.isValidObjectId(restaurantId) || typeof name !== "string" || !name.trim() ||
    !Number.isFinite(Number(price)) || Number(price) < 1 || !Number.isFinite(Number(discount)) || Number(discount) < 0 || Number(discount) > 90)
    return res.status(400).json({ message: "Add a name, a valid price, and a discount from 0 to 90%." });
  const restaurant = await Restaurant.findById(restaurantId);
  if (!restaurant) return res.status(404).json({ message: "Restaurant not found." });
  if (restaurant.menu.some(item => item.name.toLowerCase() === name.trim().toLowerCase()))
    return res.status(409).json({ message: "That dish is already on this menu." });
  restaurant.menu.push({
    name: name.trim(),
    description: typeof description === "string" && description.trim() ? description.trim() : "Freshly made in our kitchen",
    price: Number(price),
    discount: Number(discount),
    isVeg: isVeg === true || isVeg === "true"
  });
  await restaurant.save();
  res.status(201).json(restaurant);
}));
const orderStatuses = ["Placed", "Accepted", "Preparing", "Out for delivery", "Delivered", "Cancelled"];
app.get("/api/seller/orders", auth, sellerOnly, asyncHandler(async (_req, res) => {
  const deliveredCutoff = new Date(Date.now() - 2 * 60 * 1000);
  res.json(await Order.find({
    $or: [
      { status: { $ne: "Delivered" } },
      { status: "Delivered", deliveredAt: { $gt: deliveredCutoff } }
    ]
  }).populate("user", "name email phone").sort({ createdAt: -1 }));
}));
app.patch("/api/seller/orders/:id", auth, sellerOnly, asyncHandler(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({ message: "Invalid order ID." });
  const { status } = req.body;
  if (!orderStatuses.includes(status)) return res.status(400).json({ message: "Choose a valid order status." });
  const order = await Order.findById(req.params.id);
  if (!order) return res.status(404).json({ message: "Order not found." });
  if (status === "Delivered") {
    if (order.status !== "Delivered" || !order.deliveredAt) order.deliveredAt = new Date();
  } else {
    order.deliveredAt = undefined;
  }
  order.status = status;
  await order.save();
  await order.populate("user", "name email phone");
  res.json(order);
}));
app.post("/api/orders", auth, asyncHandler(async (req, res) => {
  const { items, deliveryAddress, paymentMethod } = req.body;
  if (!Array.isArray(items) || !items.length || typeof deliveryAddress !== "string" || !deliveryAddress.trim())
    return res.status(400).json({ message: "Cart and delivery address are required." });
  if (!["COD", "ONLINE_DEMO"].includes(paymentMethod))
    return res.status(400).json({ message: "Choose a supported payment method." });
  const verifiedItems = [];
  for (const item of items) {
    if (!mongoose.isValidObjectId(item?.restaurantId) || typeof item.name !== "string" ||
      !Number.isInteger(Number(item.quantity)) || Number(item.quantity) < 1 || Number(item.quantity) > 99)
      return res.status(400).json({ message: "Cart contains an invalid menu item or quantity." });
    const restaurant = await Restaurant.findById(item.restaurantId);
    const menuItem = restaurant?.menu.find(entry => entry.name === item.name);
    if (!restaurant || !menuItem)
      return res.status(400).json({ message: `${item.name} is no longer available.` });
    verifiedItems.push({
      restaurantId: restaurant._id.toString(),
      restaurantName: restaurant.name,
      name: menuItem.name,
      price: Math.round(menuItem.price * (1 - (menuItem.discount || 0) / 100)),
      quantity: Number(item.quantity)
    });
  }
  const total = verifiedItems.reduce((sum, item) => sum + item.price * item.quantity, 0);
  const order = await Order.create({
    user: req.userId, items: verifiedItems, total, deliveryAddress: deliveryAddress.trim(),
    paymentMethod, paymentStatus: paymentMethod === "COD" ? "pay_on_delivery" : "demo_only"
  });
  res.status(201).json({
    order, notice: paymentMethod === "ONLINE_DEMO"
      ? "Demo payment selected. No money was charged." : "Order placed. Pay on delivery."
  });
}));
app.get("/api/orders/my", auth, asyncHandler(async (req, res) => {
  res.json(await Order.find({ user: req.userId }).sort({ createdAt: -1 }));
}));
app.post("/api/reviews", auth, asyncHandler(async (req, res) => {
  const { restaurant, rating, comment } = req.body;
  if (!mongoose.isValidObjectId(restaurant) || !Number.isInteger(Number(rating)) ||
    Number(rating) < 1 || Number(rating) > 5 || typeof comment !== "string" || !comment.trim())
    return res.status(400).json({ message: "Choose a restaurant, rating from 1–5, and write a review." });
  res.status(201).json(await Review.create({ user: req.userId, restaurant, rating: Number(rating), comment: comment.trim() }));
}));
app.get("/api/reviews/:restaurantId", asyncHandler(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.restaurantId)) return res.status(400).json({ message: "Invalid restaurant ID." });
  res.json(await Review.find({ restaurant: req.params.restaurantId })
    .populate("user", "name").sort({ createdAt: -1 }));
}));
app.post("/api/support", auth, asyncHandler(async (req, res) => {
  const subject = typeof req.body.subject === "string" ? req.body.subject.trim() : "";
  const message = typeof req.body.message === "string" ? req.body.message.trim() : "";
  if (!subject || !message) return res.status(400).json({ message: "Add a subject and message." });
  res.status(201).json(await Message.create({ user: req.userId, subject, message }));
}));
app.get("/api/support/my", auth, asyncHandler(async (req, res) => {
  res.json(await Message.find({ user: req.userId }).sort({ createdAt: -1 }));
}));

app.use((err, _req, res, _next) => {
  console.error("API request failed:", err);
  if (err.type === "entity.parse.failed") return res.status(400).json({ message: "Request body contains invalid JSON." });
  if (err.type === "entity.too.large") return res.status(413).json({ message: "Request body is too large." });
  if (err.code === 11000) return res.status(409).json({ message: "That value is already in use." });
  if (err.name === "ValidationError" || err.name === "CastError")
    return res.status(400).json({ message: "The submitted data is invalid." });
  res.status(500).json({ message: "An unexpected server error occurred." });
});

// Seed sample restaurants on first startup.
async function seedRestaurants() {
  if (!(await Restaurant.countDocuments())) await Restaurant.insertMany([
    {
      name: "Spice Route", cuisine: "North Indian", deliveryMinutes: 30, rating: 4.6, image: "https://images.unsplash.com/photo-1585937421612-70a008356fbe?w=800", menu: [
        { name: "Paneer Tikka", description: "Smoky paneer with spices", price: 220, isVeg: true },
        { name: "Dal Makhani", description: "Slow-cooked creamy lentils", price: 180, isVeg: true },
        { name: "Veg Biryani", description: "Fragrant rice and vegetables", price: 190, isVeg: true }
      ]
    },
    {
      name: "Wok & Roll", cuisine: "Asian", deliveryMinutes: 25, rating: 4.4, image: "https://images.unsplash.com/photo-1512058564366-18510be2db19?w=800", menu: [
        { name: "Veg Hakka Noodles", description: "Wok-tossed noodles", price: 160, isVeg: true },
        { name: "Veg Momos", description: "Steamed dumplings", price: 120, isVeg: true },
        { name: "Chilli Paneer", description: "Paneer in Indo-Chinese sauce", price: 210, isVeg: true }
      ]
    },
    {
      name: "Burger Barn", cuisine: "Burgers & Snacks", deliveryMinutes: 20, rating: 4.3, image: "https://images.unsplash.com/photo-1568901346375-23c9450c58cd?w=800", menu: [
        { name: "Classic Veg Burger", description: "Crispy patty, lettuce and sauce", price: 149, isVeg: true },
        { name: "Peri Peri Fries", description: "Seasoned crispy fries", price: 99, isVeg: true }
      ]
    }
  ]);

  // Keep the expanded Indian vegetarian menu in its own restaurant.
  const vegDishes = [
    { name: "Paneer Butter Masala", description: "Soft paneer in a creamy tomato and butter gravy", price: 240, isVeg: true },
    { name: "Chole Bhature", description: "Spiced chickpeas with fluffy fried bread", price: 180, isVeg: true },
    { name: "Rajma Chawal", description: "Punjabi kidney bean curry served with steamed rice", price: 170, isVeg: true },
    { name: "Aloo Paratha", description: "Whole wheat flatbread stuffed with seasoned potato", price: 120, isVeg: true }
  ];
  const seededDishNames = new Set([
    "Paneer Butter Masala", "Chole Bhature", "Rajma Chawal", "Aloo Paratha", "Shahi Paneer",
    "Kadai Paneer", "Palak Paneer", "Malai Kofta", "Jeera Rice", "Butter Naan", "Veg Thali",
    "Pav Bhaji", "Masala Dosa"
  ].map(name => name.toLowerCase()));
  const desiredDishNames = new Set(vegDishes.map(item => item.name.toLowerCase()));

  const vegRestaurantCandidates = await Restaurant.find({ name: { $in: ["Desi Veg Kitchen", "Paneer Butter Masala"] } }).sort({ createdAt: 1 });
  let vegRestaurant = vegRestaurantCandidates.find(restaurant => restaurant.name === "Desi Veg Kitchen") || vegRestaurantCandidates[0];
  if (!vegRestaurant) {
    vegRestaurant = await Restaurant.create({
      name: "Desi Veg Kitchen",
      cuisine: "Indian Vegetarian",
      deliveryMinutes: 30,
      rating: 4.7,
      image: "https://images.unsplash.com/photo-1546833999-b9f581a1996d?w=800",
      menu: vegDishes
    });
  } else {
    vegRestaurant.name = "Desi Veg Kitchen";
    vegRestaurant.cuisine = "Indian Vegetarian";
    const uniqueMenu = [];
    const existingNames = new Set();
    for (const candidate of vegRestaurantCandidates) {
      for (const item of candidate.menu) {
        const name = item.name.toLowerCase();
        if ((!seededDishNames.has(name) || desiredDishNames.has(name)) && !existingNames.has(name)) {
          uniqueMenu.push(item);
          existingNames.add(name);
        }
      }
    }
    vegRestaurant.menu = uniqueMenu;
    for (const dish of vegDishes) {
      if (!existingNames.has(dish.name.toLowerCase())) vegRestaurant.menu.push(dish);
    }
    await vegRestaurant.save();
    const duplicateIds = vegRestaurantCandidates
      .filter(restaurant => restaurant._id.toString() !== vegRestaurant._id.toString())
      .map(restaurant => restaurant._id);
    if (duplicateIds.length) {
      await Review.updateMany({ restaurant: { $in: duplicateIds } }, { $set: { restaurant: vegRestaurant._id } });
      await Restaurant.deleteMany({ _id: { $in: duplicateIds } });
    }
  }

  // Move the dishes introduced in the previous menu update out of Spice Route.
  const movedDishNames = new Set([
    "Paneer Butter Masala", "Chole Bhature", "Rajma Chawal", "Aloo Paratha", "Shahi Paneer",
    "Kadai Paneer", "Palak Paneer", "Malai Kofta", "Jeera Rice", "Butter Naan"
  ].map(name => name.toLowerCase()));
  const spiceRoute = await Restaurant.findOne({ name: "Spice Route" });
  if (spiceRoute) {
    const originalLength = spiceRoute.menu.length;
    spiceRoute.menu = spiceRoute.menu.filter(item => !movedDishNames.has(item.name.toLowerCase()));
    if (spiceRoute.menu.length !== originalLength) await spiceRoute.save();
  }

  const internationalAsianDishes = [
    { name: "Japanese Vegetable Sushi", description: "Seasoned rice rolls with cucumber, avocado and vegetables", price: 220, isVeg: true },
    { name: "Thai Veg Pad Thai", description: "Rice noodles tossed with vegetables, peanuts and tangy tamarind sauce", price: 210, isVeg: true },
    { name: "Korean Vegetable Bibimbap", description: "Rice bowl topped with seasoned vegetables and gochujang", price: 230, isVeg: true },
    { name: "Vietnamese Fresh Spring Rolls", description: "Rice paper rolls filled with fresh vegetables and herbs", price: 170, isVeg: true }
  ];
  const dessertDishes = [
    { name: "Japanese Matcha Mochi", description: "Soft rice cakes filled with sweet matcha cream", price: 150, isVeg: true },
    { name: "Thai Mango Sticky Rice", description: "Sweet coconut sticky rice served with ripe mango", price: 180, isVeg: true },
    { name: "Korean Patbingsu", description: "Shaved ice topped with sweet red beans and fruit", price: 190, isVeg: true },
    { name: "Vietnamese Che Ba Mau", description: "Three-color layered dessert with beans, jelly and coconut", price: 160, isVeg: true }
  ];
  const internationalDishNames = new Set(internationalAsianDishes.map(item => item.name.toLowerCase()));

  // These dishes belong to their own restaurant, not the existing Wok & Roll menu.
  const wokAndRoll = await Restaurant.findOne({ name: "Wok & Roll" });
  if (wokAndRoll) {
    const originalLength = wokAndRoll.menu.length;
    wokAndRoll.menu = wokAndRoll.menu.filter(item => !internationalDishNames.has(item.name.toLowerCase()));
    if (wokAndRoll.menu.length !== originalLength) await wokAndRoll.save();
  }

  const aroundAsiaCandidates = await Restaurant.find({ name: { $in: ["Around Asia", "Asian Food", "Aaian Food"] } }).sort({ createdAt: 1 });
  let aroundAsia = aroundAsiaCandidates.find(restaurant => restaurant.name === "Around Asia") || aroundAsiaCandidates[0];
  if (!aroundAsia) {
    aroundAsia = await Restaurant.create({
      name: "Around Asia",
      cuisine: "East & Southeast Asian",
      deliveryMinutes: 30,
      rating: 4.6,
      image: "https://images.unsplash.com/photo-1547592180-85f173990554?w=800",
      menu: internationalAsianDishes
    });
  } else {
    aroundAsia.name = "Around Asia";
    aroundAsia.cuisine = "East & Southeast Asian";
    const dessertNames = new Set(dessertDishes.map(item => item.name.toLowerCase()));
    const uniqueMenu = [];
    const existingNames = new Set();
    for (const candidate of aroundAsiaCandidates) {
      for (const item of candidate.menu) {
        const name = item.name.toLowerCase();
        if (!dessertNames.has(name) && !existingNames.has(name)) {
          uniqueMenu.push(item);
          existingNames.add(name);
        }
      }
    }
    aroundAsia.menu = uniqueMenu;
    for (const dish of internationalAsianDishes) {
      if (!existingNames.has(dish.name.toLowerCase())) aroundAsia.menu.push(dish);
    }
    await aroundAsia.save();
    const duplicateIds = aroundAsiaCandidates
      .filter(restaurant => restaurant._id.toString() !== aroundAsia._id.toString())
      .map(restaurant => restaurant._id);
    if (duplicateIds.length) {
      await Review.updateMany({ restaurant: { $in: duplicateIds } }, { $set: { restaurant: aroundAsia._id } });
      await Restaurant.deleteMany({ _id: { $in: duplicateIds } });
    }
  }

  const dessertsKitchenImage = "https://www.cookefast.com/wp-content/uploads/2025/04/oreo-cookie-dessert-cups.png";
  let dessertsKitchen = await Restaurant.findOne({ name: "Desserts Kitchen" });
  if (!dessertsKitchen) {
    await Restaurant.create({
      name: "Desserts Kitchen",
      cuisine: "Desserts",
      deliveryMinutes: 25,
      rating: 4.7,
      image: dessertsKitchenImage,
      menu: dessertDishes
    });
  } else {
    const existingNames = new Set(dessertsKitchen.menu.map(item => item.name.toLowerCase()));
    const missingDishes = dessertDishes.filter(item => !existingNames.has(item.name.toLowerCase()));
    const imageChanged = dessertsKitchen.image !== dessertsKitchenImage;
    if (imageChanged) dessertsKitchen.image = dessertsKitchenImage;
    if (missingDishes.length) {
      dessertsKitchen.menu.push(...missingDishes);
    }
    if (missingDishes.length || imageChanged) await dessertsKitchen.save();
  }
}

async function seedSeller() {
  const email = (process.env.SELLER_EMAIL || "seller@quickbite.demo").toLowerCase();
  const password = process.env.SELLER_PASSWORD || "QuickBiteSeller!2026";
  let seller = await User.findOne({ email });
  if (!seller) seller = await User.create({ name: "QuickBite Kitchen", email, passwordHash: await bcrypt.hash(password, 12), role: "seller" });
  else if (seller.role !== "seller") { seller.role = "seller"; await seller.save(); }
  return seller;
}

async function connectMongo() {
  const uri = process.env.MONGO_URI || "mongodb://127.0.0.1:27017/quickbite";
  const localUri = "mongodb://127.0.0.1:27017/quickbite";
  const options = { serverSelectionTimeoutMS: 12000, dbName: "quickbite" };
  try {
    await mongoose.connect(uri, options);
    console.log(`Connected to MongoDB database: ${mongoose.connection.name}`);
    return;
  } catch (err) {
    const atlasUnreachable = /mongodb\.net/i.test(uri) && uri !== localUri;
    if (process.env.NODE_ENV === "production") throw err;
    if (!atlasUnreachable) throw err;
    console.error("MongoDB Atlas is unreachable:", err.message);
    for (const [address, server] of err.reason?.servers || []) {
      const cause = server.error?.cause || server.error;
      const detailMessage = String(cause?.message || "")
        .replace(/mongodb(?:\+srv)?:\/\/[^@\s]+@/gi, "mongodb://[redacted]@");
      console.error(
        `Atlas server ${address}: ${cause?.code || cause?.codeName || cause?.name || server.type}` +
        (detailMessage ? ` - ${detailMessage}` : "")
      );
    }
    console.error("Connecting to local MongoDB instead.");
    await mongoose.connect(localUri, { serverSelectionTimeoutMS: 5000 });
    console.log(`Connected to local MongoDB database: ${mongoose.connection.name}`);
  }
}

async function startServer() {
  const port = Number(process.env.PORT || 3000);
  if (!Number.isInteger(port) || port < 1 || port > 65535)
    throw new Error("PORT must be an integer between 1 and 65535.");
  if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32 ||
    process.env.JWT_SECRET.startsWith("replace_with_"))
    throw new Error("Set JWT_SECRET in server/.env to a random value at least 32 characters long.");
  if (process.env.NODE_ENV === "production" && !process.env.MONGO_URI)
    throw new Error("Set MONGO_URI to the production MongoDB Atlas connection string.");
  if (process.env.NODE_ENV === "production" && (!process.env.SELLER_EMAIL || !process.env.SELLER_PASSWORD || process.env.SELLER_PASSWORD.length < 16))
    throw new Error("Set SELLER_EMAIL and a SELLER_PASSWORD of at least 16 characters for production.");

  await connectMongo();
  await seedRestaurants();
  await seedSeller();
  app.listen(port, () => console.log(`QuickBite API running at http://localhost:${port}`));
}

startServer().catch(err => {
  console.error("Server startup failed:", err.message);
  for (const [address, server] of err.reason?.servers || []) {
    const cause = server.error;
    const detail = cause?.cause || cause;
    const detailMessage = String(detail?.message || "")
      .replace(/mongodb(?:\+srv)?:\/\/[^@\s]+@/gi, "mongodb://[redacted]@");
    console.error(
      `MongoDB server ${address}: ${detail?.code || detail?.codeName || detail?.name || server.type}` +
      (detailMessage ? ` - ${detailMessage}` : "")
    );
  }
  process.exit(1);
});
