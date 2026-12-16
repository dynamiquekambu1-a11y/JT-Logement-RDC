-- Demo listings so the marketplace is not empty. Demo listings cannot be purchased (blocked server-side).
-- Delete them before launch:  delete from public.properties where is_demo;
with p as (
  insert into public.properties (title, property_type, monthly_rent, city, suburb, university, bedrooms, bathrooms, furnished, available_from, description, status, is_demo, published_at, expires_at, likes, views)
  values
  ('Furnished Student Room','Single room',3000,'Durban','Berea','UKZN',1,1,true,current_date,'Bright furnished room close to campus transport, with Wi-Fi, a desk and shared kitchen.','active',true,now()-interval '1 day',now()+interval '10 years',24,180),
  ('Modern 2-Bedroom Apartment','Apartment',7800,'Cape Town','Observatory','University of Cape Town',2,1,true,current_date,'Secure apartment a short walk from UCT shuttle routes. Prepaid electricity.','active',true,now()-interval '2 days',now()+interval '10 years',31,240),
  ('Shared Room near Campus','Shared room',2200,'Pretoria','Hatfield','University of Pretoria',1,1,false,current_date,'Affordable shared room in a student house with a garden and braai area.','active',true,now()-interval '3 days',now()+interval '10 years',12,96),
  ('Garden Cottage Bachelor','Bachelor room',3600,'Pietermaritzburg','Scottsville','UKZN',1,1,true,current_date,'Private bachelor cottage with its own entrance and fibre internet.','active',true,now()-interval '4 days',now()+interval '10 years',18,130),
  ('Student Residence Single','Student residence',4200,'Johannesburg','Braamfontein','University of the Witwatersrand',1,1,true,current_date,'Residence-style room with 24h security and study lounge.','active',true,now()-interval '5 days',now()+interval '10 years',40,320),
  ('Family-Style Student House','House',12500,'Stellenbosch','Die Boord','Stellenbosch University',4,2,false,current_date,'Spacious four-bedroom house ideal for a group of students. Fenced yard.','active',true,now()-interval '6 days',now()+interval '10 years',22,210),
  ('Sunny 1-Bedroom Flat','Apartment',5400,'Gqeberha','Summerstrand','Nelson Mandela University',1,1,true,current_date,'Sea-breeze flat five minutes from the Summerstrand campus.','active',true,now()-interval '7 days',now()+interval '10 years',15,150),
  ('Quiet Single Room','Single room',2800,'Bloemfontein','Universitas','University of the Free State',1,1,false,current_date,'Quiet room in a family home. Meals can be arranged.','active',true,now()-interval '8 days',now()+interval '10 years',9,70)
  returning id, title
)
insert into public.property_images (property_id, url, position)
select p.id, v.url, 0 from p join (values
  ('Furnished Student Room','https://images.unsplash.com/photo-1522708323590-d24dbb6b0267?auto=format&fit=crop&w=900&q=70'),
  ('Modern 2-Bedroom Apartment','https://images.unsplash.com/photo-1502672260266-1c1ef2d93688?auto=format&fit=crop&w=900&q=70'),
  ('Shared Room near Campus','https://images.unsplash.com/photo-1505691938895-1758d7feb511?auto=format&fit=crop&w=900&q=70'),
  ('Garden Cottage Bachelor','https://images.unsplash.com/photo-1560448204-e02f11c3d0e2?auto=format&fit=crop&w=900&q=70'),
  ('Student Residence Single','https://images.unsplash.com/photo-1493809842364-78817add7ffb?auto=format&fit=crop&w=900&q=70'),
  ('Family-Style Student House','https://images.unsplash.com/photo-1568605114967-8130f3a36994?auto=format&fit=crop&w=900&q=70'),
  ('Sunny 1-Bedroom Flat','https://images.unsplash.com/photo-1484154218962-a197022b5858?auto=format&fit=crop&w=900&q=70'),
  ('Quiet Single Room','https://images.unsplash.com/photo-1512917774080-9991f1c4c750?auto=format&fit=crop&w=900&q=70')
) as v(title, url) on v.title = p.title;
