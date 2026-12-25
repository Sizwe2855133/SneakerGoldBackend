require("dotenv").config();
const { sendMail, verifyMail,html } = require("./mailer");
const express=require("express");
const app=express();
const mysql=require("mysql2");
const cors=require("cors");
const jwt=require("jsonwebtoken");
const multer=require("multer");
const cron=require("node-cron");
const sharp=require("sharp");
const axios=require("axios")
const path=require("path");
const cloudinary = require("cloudinary").v2;
const dayjs=require("dayjs");
const uuid=require("uuid");
const bcrypt=require("bcrypt");
const nodemailer=require('nodemailer');
const { randomInt } = require("crypto");
const salt=10;
const PORT=process.env.port;
const JWT_CODE=process.env.code;
const CHARS = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
console.log("Cloudinary key loaded:", Boolean(cloudinary.config().api_key));
app.use(express.urlencoded({extended:true}));
app.use(express.json());
app.use(cors({
  origin: [
    "https://sneakergold.belinearnetworks.workers.dev",
    "http://localhost:5173",
  ],
  methods: ["GET", "POST", "PUT", "PATCH", "DELETE"],
  credentials: true,
}));


const con=mysql.createConnection({
 user:process.env.MYSQL_USER,
 password:process.env.MYSQL_PASSWORD,
 host:process.env.DB_HOST,
 database:process.env.MYSQL_DATABASE,
 port:process.env.DB_PORT,
 ssl: {
  minVersion: "TLSv1.2",
  rejectUnauthorized: true,
},

})

con.connect(err=>{
    if(err) throw err;
    console.log("Mysql Working")
});

cron.schedule("* * * * *", async () => {
  try {
    const [result] = await con.promise().query(`DELETE FROM users WHERE verified = 0 AND created < NOW() - INTERVAL 15 MINUTE`);

    if (result.affectedRows) {
      console.log(`Removed ${result.affectedRows} unverified users`);
    }
  } catch (err) {
    console.error("Cleanup failed:", err);
  }
});


async function NotAuthenticated(req,res,next){
    try{
        const token =req.query.token;
       
        const verified=jwt.verify(token,JWT_CODE);

        if(verified.user_type==="admin"){
           next()
        }       
    }catch(error){
        if(error){
            return res.status(400).json({status:false,reason:"Not Authenticated"});
        }
    }

}

function UserAuth(req,res,next){
    try{
        const token=req.query.token;

        const verified=jwt.verify(token,JWT_CODE);
        next()
    }catch(error){
        if(error){
            return res.status(400).json({status:false,reason:"NotAuthenticated"});
        }
    }
}

function randomCode(length = 8) {
    let code = "";
    for (let i = 0; i < length; i++) {
        code += CHARS[randomInt(CHARS.length)];
    }
    return code;
}

async function GetCode() {
    while (true) {
        const code = randomCode();
        const [rows] = await con.promise().query(
            "SELECT 1 FROM orders WHERE id = ? LIMIT 1",
            [code]
        );
        if (rows.length === 0) return code;
    }
}

const uploadImage = (buffer) =>
  new Promise((resolve, reject) => {
    cloudinary.uploader
      .upload_stream({ folder: "brands" }, (err, result) =>
        err ? reject(err) : resolve(result.secure_url)
      )
      .end(buffer);
});

const storage=multer.memoryStorage();

const upload=multer({storage});

app.post("/login",async(req,res)=>{
    try {
        const {password,email}=req.body;

        if(!password||!email){
            return res.json({status:false,reason:"No password or email was provided"})
        }

        const [user]=await con.promise().query("SELECT * from users where email=? and verified=?",[email,true]);

        if(user.length==0){
            return res.json({status:false,reason:"No user with that email have been found"});
        }
        let data=user[0];

        const status=await bcrypt.compare(password,data.password);

        if(!status){
            return res.json({status:false,reason:"Incorrect password"})
        }


        const token=jwt.sign({id:data.id,email},JWT_CODE,{expiresIn:"24h"})

        return res.json({status:true,token})
    } catch (error) {
        if(error) throw error
    }
});


app.post("/signup",async (req,res)=>{
    try {
        const {firstName,lastName,email,password}=req.body;

        const HashedPassword=await bcrypt.hash(password,salt);
        const id=uuid.v4();

        const [check]=await con.promise().query("SELECT * FROM users where email=?",[email]);

        if(check.length>0){
            return res.status(400).json({status:false,reason:"User with that email account already exists"})
        }

        await con.promise().query("INSERT INTO users(id,firstName,lastName,password,email,verified,created) VALUES(?,?,?,?,?,?,?)",[id,firstName,lastName,HashedPassword,email,false,dayjs().format("YYYY-MM-DD HH:mm:ss")]);

        const token=jwt.sign({id,email},JWT_CODE,{expiresIn:"30m"})
        const link = `https://sneakergold.belinearnetworks.workers.dev/verify?token=${token}`;
    
        await sendMail({
            to: email,
            subject: "Verify your account",
            body:html `
                <p>Hi ${firstName},</p>
                <p>Please click the link below to verify your account. Note that it expires in 30 minutes.</p>
                <p><a href="${link}">Verify my account</a></p>
                <p>Thank you</p>`,
        });
    
        return res.json({status:true})
    } catch (error) {
        if(error) throw error;
    }
});

app.get("/verify",async(req,res)=>{
    try {
        const {token}=req.query;
        const verified=jwt.verify(token,JWT_CODE);

        await con.promise().query("UPDATE users SET verified=? where id=?",[true,verified.id]);
        const NewToken=jwt.sign({status:true},JWT_CODE,{expiresIn:"48h"})
        return res.json({status:true,token:NewToken})
    } catch (error) {
        if(error) throw error
    }
})


app.get("/home",async (req,res)=>{
    try{
        const [brands]=await con.promise().query("SELECT * FROM brands");

        const [products]=await con.promise().query("SELECT * FROM products LIMIT 20");

        for(const product of products){
            const [files]=await con.promise().query("SELECT file FROM files where product_id=?",[product.id]);

            product.images=files
        }

        return res.json({status:true,products,brands});
    }catch(err){
        if(err){
            throw err
        }
    }
});

app.post("/checkout",UserAuth,async(req,res)=>{
    try {
        console.log("token:",req.query.token)
        const decoded=jwt.verify(req.query.token,JWT_CODE);
        console.log("Decoded:",decoded)
        console.log("Body:",req.body)
        const cart=req.body;
        console.log("Cart:",cart);

        if(cart.length==0){
            return res.json({status:false,reason:"No products in the cart."})
        }

        const id = await GetCode();
        console.log("ID:",id);
        let TotalCostBeforeDelivery=0
        for(const product of cart){
            let cost=0
            const [[p]]=await con.promise().query("SELECT price FROM products where id=?",[product.id]);
            cost=Number(product.qty)*Number(p.price);
            TotalCostBeforeDelivery+=cost
            await con.promise().query("INSERT INTO orders(id,order_id,user_id,product_id,quantity,cost,color,sizes,status,ordered) VALUES(?,?,?,?,?,?,?,?,?,?)",[uuid.v4(),id,decoded.id,product.id,product.qty,cost,JSON.stringify(product.colors),JSON.stringify(product.size),"CREATED",dayjs().format("YYYY-MM-DD HH:mm:ss")]);
        }
    
        await con.promise().query("update orders set TotalCostBeforeDelivery=? where order_id=?",[TotalCostBeforeDelivery,id]);

        return res.json({status:true,url:`https://sneakergold.belinearnetworks.workers.dev/order/${id}`});
    } catch (error) {
        if(error) throw error;
    }
});

app.get("/get-order/:order_id",UserAuth,async (req,res)=>{
    try {
        console.log("Request reached")

        const decoded=jwt.verify(req.query.token,JWT_CODE);
        const [order]=await con.promise().query("SELECT * from orders where order_id=? and user_id=?",[req.params.order_id,decoded.id]);

        if(order.length==0){
            return res.json({status:false,reason:"You do not have permission to view this order"});
        }
         console.log("Returning:",order)
        return res.json({status:true,orders:order});
    } catch (error) {
        if(error) throw error;
    }
})

app.post('/complete/order/:order_id',UserAuth,async (req,res)=>{
    try {
        const {delivery}=req.body;
        console.log("Delivery",delivery);

        let delivery_price=delivery.type==1?59.95:109.95;

        await con.promise().query("UPDATE orders SET delivery_cost=?,total=TotalCostBeforeDelivery+? WHERE order_id=?",[delivery_price,delivery_price,req.params.order_id]);

        const [[users]]=await con.promise().query("SELECT u.id,u.firstName,u.lastName,u.email,o.total from users u JOIN orders o ON o.user_id=u.id where o.order_id=?",[req.params.order_id])

        const response = await axios.post(
          "https://api.paystack.co/transaction/initialize",
          {
            email:users.email,
            first_name:users.firstName,
            last_name:users.lastName,
            amount: users.total*100, 
            callback_url: "https://sneakergold.belinearnetworks.workers.dev/payment-success"
          },
          {
            headers: {
              Authorization: `Bearer ${process.env.PAYSTACK_SECRET_KEY}`,
              "Content-Type": "application/json"
            }
          }
        );

        await con.promise().query("INSERT INTO payment VALUES(?,?,?,?,?,?,?,?,?,?,?)",[uuid.v4(),users.id,req.params.order_id,response.data.data.reference,"STARTED",users.total,"payment",delivery.store,delivery.storeName,dayjs().format("YYYY-MM-DD HH:mm:ss"),null]);
        return res.status(200).json({status:true,payment_url:response.data.data.authorization_url})
    } catch (error) {
        if(error) throw error;
    }
});

app.post("/get-store", UserAuth, async (req, res) => {
    try {
        console.log("Body:",req.body)
        const { latitude, longitude, accuracy } = req.body;
        const query="pep store near me"
        console.log("Inside");

        if (
            typeof latitude !== "number" ||
            typeof longitude !== "number" ||
            !Number.isFinite(latitude) ||
            !Number.isFinite(longitude) ||
            latitude < -90 || latitude > 90 ||
            longitude < -180 || longitude > 180
        ) {
            console.log("Something is wrong with coords")
            return res.status(400).json({
                status: false,
                reason: "Invalid coordinates"
            });
        }
        console.log("Query:",query);
        console.log("Type:",typeof query);
        if (!query || typeof query !== "string") {
            console.log("No query")
            return res.status(400).json({
                status: false,
                reason: "Search query is required"
            });
        }

        const googleResponse = await fetch(
            "https://places.googleapis.com/v1/places:searchText",
            {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                    "X-Goog-Api-Key": process.env.GOOGLE_MAPS_API_KEY,
                    "X-Goog-FieldMask": [
                        "places.id",
                        "places.displayName",
                        "places.formattedAddress",
                        "places.location",
                        "places.googleMapsUri",
                        "places.rating"
                    ].join(",")
                },
                body: JSON.stringify({
                    textQuery: query,
                    pageSize: 5,
                    rankPreference: "DISTANCE",
                    locationBias: {
                        circle: {
                            center: {
                                latitude,
                                longitude
                            },
                            radius: Math.min(
                                Math.max(accuracy || 5000, 1000),
                                50000
                            )
                        }
                    }
                })
            }
        );

        const data = await googleResponse.json();
        console.log("Data:",data);

        if (!googleResponse.ok) {
            console.error("Google Places error:", data);

            return res.status(502).json({
                status: false,
                reason: "Google Places API failed"
            });
        }

        return res.json({
            status: true,
            stores: data.places || []
        });

    } catch (error) {
        console.error(error);

        return res.status(500).json({
            status: false,
            reason: "Internal server error"
        });
    }
});

app.get("/get-orders",UserAuth,async (req,res)=>{
    try {
        const verified=jwt.verify(req.query.token,JWT_CODE);
      
        const [orders] = await con.promise().query(
          `SELECT order_id,
                MIN(ordered) AS ordered,
                ANY_VALUE(total) AS total,
                ANY_VALUE(delivery_cost) AS delivery_cost,
                JSON_ARRAYAGG(JSON_OBJECT( 'product_id',product_id,'sizes', sizes, 'color', color, 'quantity', quantity, 'TotalCostBeforeDelivery',TotalCostBeforeDelivery )) AS items
           FROM orders
           WHERE user_id = ?
           GROUP BY order_id
           ORDER BY ordered DESC`,
          [verified.id]
        );
        // Some drivers/DBs return items as a string:
        orders.forEach((o) => { if (typeof o.items === "string") o.items = JSON.parse(o.items); });
        for(const order of orders){
            for(const item of order.items){
                console.log(item.color)
                const [[product]]=await con.promise().query("SELECT * FROM products where id=?",[item.product_id]);
                item.product=product
            }
        }

        return res.status(200).json({status:true,orders})
    } catch (error) {
        if(error) throw error;
    }
})

app.post("/admin/login",async (req,res)=>{
    try {
        const {email,password}=req.body;
        if(!password||!email){
            return res.json({status:false,reason:"No password or email was provided"})
        }

        const [user]=await con.promise().query("SELECT * from admins where email=?",[email]);

        if(user.length==0){
            return res.json({status:false,reason:"No user with that email have been found"});
        }
        let data=user[0];
      
        const status=await bcrypt.compare(password,data.password);
       
        if(!status){
            return res.json({status:false,reason:"Incorrect password"})
        }

    
        const token=jwt.sign({status:true,user_type:"admin"},JWT_CODE,{expiresIn:"2h"});
  
        return res.json({status:true,token})
    } catch (error) {
        if(error) throw error;
    }
});

app.get("/admin/me",NotAuthenticated,async (req,res)=>{
    try {
      
        return res.json({status:true})
    } catch (error) {
        if(error) throw error;
    }
})

app.get("/admin/products",NotAuthenticated,async (req,res)=>{
    try {

        const [products]=await con.promise().query("SELECT * from products");

        for(const p of products){
          const [images]=await con.promise().query("SELECT file FROM files where product_id=?",[p.id]);
          const i=images.map(file=>(file.file));
          p.images=i;
        }

        return res.status(200).json({status:true,products});
    } catch (error) {
        if(error) throw error;
    }
});

app.get("/admin/brands",NotAuthenticated,async (req,res)=>{
    try {
        const [brands]=await con.promise().query("SELECT * FROM brands");

        return res.status(200).json({status:true,brands})
        
    } catch (error) {
        if(error) throw error;
    }
})

app.post("/admin/products",NotAuthenticated,upload.array("images",10),async (req,res)=>{
    try {
        const {name,colors,available,price,sub,brand,sizes}=req.body;

        if(req.files.length==0){
            return res.json({status:false,reason:"No files were upload for the product"})
        }

        const id=uuid.v4();
        const now=dayjs().format("YYYY-MM-DD HH:mm:ss");

        for(const file of req.files){
            const buffer = await sharp(file.buffer).jpeg({ quality: 80 }).toBuffer();
            const imageUrl = await uploadImage(buffer);
            await con.promise().query("INSERT INTO files(id,product_id,file,added) VALUES(?,?,?,?)",[uuid.v4(),id,imageUrl,now]);
        }

        await con.promise().query("INSERT INTO products(id,name,price,available_sizes,colors,sub,brand,available,sales,added) VALUES(?,?,?,?,?,?,?,?,?,?)",[id,name,price,JSON.stringify(sizes),JSON.stringify(colors),sub,brand,available,0,now]);
        return res.status(200).json({status:true});
    } catch (error) {
        if(error) throw error
    }
});

app.post("/admin/brands",NotAuthenticated,upload.single("logo"),async(req,res)=>{
    try {
        if(!req.file){
            return res.status(400).json({status:false,reason:"No logo has been uploaded"});
        }else{
            const id=uuid.v4();
            const now=dayjs().format("YYYY-MM-DD HH:mm:ss");

            const buffer = await sharp(req.file.buffer).jpeg({ quality: 80 }).toBuffer();
            const imageUrl = await uploadImage(buffer);


            await con.promise().query("INSERT INTO files(id,product_id,file,added) VALUES(?,?,?,?)",[uuid.v4(),id,imageUrl,now]);
            await con.promise().query("INSERT INTO brands(id,name,logo,sub,created) VALUES(?,?,?,?,?)",[id,req.body.name,imageUrl,req.body.sub,now])
            return res.status(200).json({status:true})
        }
    } catch (error) {
        if(error) throw error;
    }
});

app.post("/verify-payment",async(req,res)=>{
    try{
      const { reference } = req.body;
      const response = await axios.get(
      `https://api.paystack.co/transaction/verify/${reference}`,
      {
        headers: {
          Authorization: `Bearer ${process.env.PAYSTACK_SECRET_KEY}`
        }
      }
    );

    const data = response.data.data;
    if(data.status === "success"){
        await con.promise().query("UPDATE payment SET status=? WHERE reference=?",["COMPLETED",reference]);
        const [[x]]=await con.promise().query("SELECT * FROM payment where reference=?",[reference])
        await con.promise().query("UPDATE orders SET status=? where order_id=?",['PAID',x.to]);
        return res.json({status:true})
    }
    }catch (error) {
        if(error) throw error;
    }
})

app.listen(PORT,err=>{
    if(err) throw err;
    console.log(`server running on port: ${PORT}`);
    verifyMail();
})
