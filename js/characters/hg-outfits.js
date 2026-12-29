// The fit follows the source HG clothing mesh, never catalogue order or body size.
// Columns: source set, upper cut, print, leg/skirt cut, finish, shoes,
// inner atlas cell, then shell, trim, lower fabric and ink in sRGB.
const outfits = new Map();
function dress(id, source, top, motif, bottom, finish, shoes, inner, shell, trim, lower, ink) {
  outfits.set('hg_' + id, {source, top, motif, bottom, finish, shoes, inner, shell, trim, lower, ink});
}
export const streetOutfit = id => outfits.get(id);

dress('tara', 'Dress', 'dress', 'flowers', 'plain', 'solid', 'sneaker', 0, 0xaf3937, 0xfff3d4, 0xbe432f, 0xf5c089);
dress('karla', 'Dress', 'flare', 'flowers', 'plain', 'solid', 'sneaker', 0, 0x41605c, 0xd6ac52, 0x243846, 0xfff1d2);
dress('kristyna', 'Dress', 'highlow', 'plain', 'plain', 'solid', 'runner', 0, 0x334961, 0xeee4cd, 0x243148, 0xc16b56);
dress('lenka', 'Dress', 'dress', 'breton', 'plain', 'solid', 'sneaker', 0, 0xd8cabe, 0x174051, 0x333947, 0xa13543);
dress('helena', 'Dress', 'flare', 'plain', 'plain', 'solid', 'sneaker', 0, 0x703b57, 0xe6c9ac, 0x7d3445, 0xf2bc77);

dress('owen', 'Weekend_Warrior', 'hoodie', 'plain', 'wide', 'denim', 'sneaker', 0, 0x28625a, 0xebd1b3, 0x4c627a, 0xa45932);
dress('zdenek', 'Weekend_Warrior', 'loose', 'chevron', 'relaxed', 'solid', 'sneaker', 0, 0x924239, 0xe4b36e, 0xb3a88d, 0xf1e5c4);
dress('eduard', 'Weekend_Warrior', 'track', 'plain', 'jogger', 'solid', 'runner', 0, 0x2c435a, 0xd9dee0, 0x344354, 0xed7840);
dress('bohdan', 'Weekend_Warrior', 'vest', 'plain', 'cargo', 'solid', 'runner', 0, 0x857d50, 0x253947, 0x424941, 0xd28d39);

dress('emma', 'Relaxed_Weekday', 'plain', 'breton', 'relaxed', 'denim', 'sneaker', 0, 0xece3cb, 0x242f4c, 0x718196, 0xb84d38);
dress('julie', 'Relaxed_Weekday', 'loose', 'summit', 'wide', 'denim', 'runner', 0, 0x913c42, 0xf6dab7, 0x6489a3, 0x252a37);
dress('daniela', 'Relaxed_Weekday', 'tunic', 'plain', 'plain', 'solid', 'sneaker', 0, 0xad7455, 0x3c6767, 0x303443, 0xc1945f);
dress('adela', 'Relaxed_Weekday', 'plain', 'flowers', 'wide', 'solid', 'sneaker', 0, 0x43606e, 0x234854, 0xc5b995, 0xd9c7a6);

dress('ben', 'Open_Suit', 'suit', 'window', 'plain', 'solid', 'leather', 19, 0x314350, 0x9cacb8, 0x314350, 0xbc7752);
dress('miroslav', 'Open_Suit', 'suit', 'window', 'relaxed', 'solid', 'leather', 19, 0x4b545b, 0xb3bdc1, 0x39424b, 0xbe7352);
dress('filip', 'Open_Suit', 'open', 'plain', 'wide', 'denim', 'leather', 19, 0x917766, 0x573e34, 0x43536c, 0xe4b780);
dress('honza', 'Open_Suit', 'suit', 'plain', 'plain', 'solid', 'leather', 19, 0x20252e, 0x859dbc, 0x383e45, 0x90565c);

dress('maya', 'Springtime', 'plain', 'plain', 'skirt', 'floral', 'sneaker', 0, 0x31574a, 0xa6b27f, 0xd4a84e, 0xf1e4b1);
dress('olga', 'Springtime', 'plain', 'plain', 'plain', 'floral', 'sneaker', 0, 0xe9d8bd, 0xfbcc71, 0x832431, 0xf4c9a9);
dress('aneta', 'Springtime', 'plain', 'breton', 'flounce', 'solid', 'sneaker', 0, 0xebded4, 0x673c42, 0x2c4951, 0xae704e);
dress('ivana', 'Springtime', 'plain', 'summit', 'skirt', 'solid', 'runner', 0, 0x3b424d, 0xc8e3d3, 0xc3ad88, 0xe89b54);

dress('jude', 'Bomber look', 'bomber', 'quilt', 'plain', 'solid', 'sneaker', 25, 0x6f3a29, 0xe4d8c6, 0x474a47, 0x383b32);
dress('ladislav', 'Bomber look', 'bomber', 'quilt', 'relaxed', 'denim', 'sneaker', 25, 0x2f4d47, 0xeadaac, 0x515566, 0xfcfae9);
dress('jiri', 'Bomber look', 'work', 'plain', 'cargo', 'solid', 'sneaker', 25, 0x344b63, 0xb87e4c, 0x3e4b4c, 0xdcb96d);
dress('daniel', 'Bomber look', 'hoodie', 'chevron', 'jogger', 'solid', 'runner', 25, 0x77424a, 0xc2996e, 0x393342, 0xf2e0c3);

dress('clara', 'Pantsuit', 'suit', 'plain', 'wide', 'solid', 'leather', 19, 0x215958, 0xe2e8dd, 0x29464e, 0xd4a677);
dress('lucie', 'Pantsuit', 'open', 'window', 'plain', 'solid', 'leather', 19, 0x8c575e, 0xd8a6ac, 0x342c40, 0xecd1ab);
dress('renata', 'Pantsuit', 'suit', 'plain', 'relaxed', 'solid', 'leather', 19, 0x655c50, 0xf3e0aa, 0xb49e81, 0x8f5151);
dress('alice', 'Pantsuit', 'suit', 'window', 'plain', 'solid', 'leather', 19, 0x30375c, 0x9399b8, 0x383e64, 0xc56a52);

dress('hugo', 'BBQ_Barry', 'open', 'check', 'plain', 'solid', 'runner', 25, 0x875041, 0x37424b, 0xb59c75, 0xf0cb8b);
dress('antonin', 'BBQ_Barry', 'work', 'plain', 'cargo', 'solid', 'runner', 25, 0x9f7345, 0x273849, 0x424e60, 0xf6dc91);
dress('boris', 'BBQ_Barry', 'open', 'plain', 'relaxed', 'solid', 'sneaker', 25, 0x416876, 0xf7dfc2, 0xedd0a6, 0xcf6a48);
dress('pavel', 'BBQ_Barry', 'bomber', 'plain', 'plain', 'solid', 'sneaker', 25, 0x585342, 0xa66e40, 0x3b4146, 0xe4d4a9);

dress('luna', 'Skinny_Look', 'hoodie', 'summit', 'wide', 'denim', 'sneaker', 0, 0x785573, 0xf1d7ae, 0x556b89, 0xe58864);
dress('zuzana', 'Skinny_Look', 'loose', 'breton', 'plain', 'solid', 'sneaker', 0, 0xb76547, 0xf1e1cd, 0x272e39, 0x3c4548);
dress('sona', 'Skinny_Look', 'track', 'chevron', 'jogger', 'solid', 'runner', 0, 0x36445e, 0x68ada3, 0x29334b, 0xf0ce90);
dress('jitka', 'Skinny_Look', 'tunic', 'plain', 'relaxed', 'denim', 'runner', 0, 0x437c74, 0xddb38f, 0x415472, 0xedd8c2);

dress('george', 'Stylish_Casual', 'open', 'check', 'relaxed', 'denim', 'sneaker', 25, 0x9c403a, 0x273d44, 0x566573, 0xe3bd91);
dress('igor', 'Stylish_Casual', 'work', 'plain', 'cargo', 'solid', 'sneaker', 25, 0x656446, 0x2e3633, 0x424940, 0xedb55d);
dress('vilem', 'Stylish_Casual', 'vest', 'quilt', 'plain', 'solid', 'runner', 25, 0x9e5737, 0x2c3b4a, 0x343b44, 0xe2c7a3);
dress('radek', 'Stylish_Casual', 'open', 'plain', 'wide', 'denim', 'sneaker', 25, 0x445870, 0xbcc6c6, 0x6f8a9e, 0xa96140);

dress('jessica', 'Presentation', 'work', 'plain', 'relaxed', 'solid', 'leather', 0, 0x576b7a, 0x293845, 0xb29f85, 0xc39261);
dress('vera', 'Presentation', 'plain', 'plain', 'wide', 'solid', 'runner', 0, 0x31656c, 0xd5eddc, 0xd1bc9e, 0xc0844a);
dress('irena', 'Presentation', 'open', 'check', 'plain', 'denim', 'sneaker', 0, 0x87465b, 0x3f3d54, 0x36485f, 0xdce0dc);
dress('klara', 'Presentation', 'hoodie', 'plain', 'jogger', 'solid', 'runner', 0, 0xb6866b, 0xece4cb, 0x453a3e, 0x824b56);

dress('nico', 'Relaxed Fit', 'hoodie', 'plain', 'jogger', 'solid', 'sneaker', 0, 0x3a615c, 0xdedab7, 0x323c48, 0xb4764a);
dress('vojtech', 'Relaxed Fit', 'loose', 'summit', 'relaxed', 'solid', 'sneaker', 0, 0x393344, 0xe8d2b4, 0x616049, 0xdc8a43);
dress('franta', 'Relaxed Fit', 'track', 'chevron', 'jogger', 'solid', 'runner', 0, 0x194859, 0xd77c36, 0x193b49, 0xefddac);
dress('rudolf', 'Relaxed Fit', 'vest', 'quilt', 'cargo', 'solid', 'sneaker', 0, 0x796b4f, 0x334354, 0x3e4544, 0xe4a63c);

dress('abby', 'Weekend_Warrior', 'track', 'plain', 'jogger', 'solid', 'runner', 0, 0x89384f, 0xf2cec1, 0x492e40, 0xf2ad68);
dress('dorota', 'Weekend_Warrior', 'plain', 'breton', 'relaxed', 'denim', 'sneaker', 0, 0xdbd9cc, 0x172e4b, 0x537999, 0xb13b2c);
dress('amalie', 'Weekend_Warrior', 'hoodie', 'plain', 'wide', 'denim', 'sneaker', 0, 0xd7ac6e, 0x53303e, 0x567185, 0xf4e0bb);
dress('radka', 'Weekend_Warrior', 'vest', 'quilt', 'plain', 'solid', 'sneaker', 0, 0x285561, 0xf2c8a9, 0x2c2d3b, 0xc99860);

dress('jack', 'Stock_Exchange', 'suit', 'plain', 'plain', 'solid', 'leather', 0, 0x44505a, 0xc1c8cc, 0x343944, 0xa84145);
dress('jakub', 'Stock_Exchange', 'vest', 'window', 'relaxed', 'solid', 'leather', 0, 0x685652, 0xefdebd, 0x4d4947, 0x963c39);
dress('krystof', 'Stock_Exchange', 'suit', 'window', 'plain', 'solid', 'leather', 0, 0x424053, 0x958691, 0x413b47, 0x867851);
dress('denis', 'Stock_Exchange', 'plain', 'plain', 'wide', 'solid', 'leather', 0, 0x7999ae, 0x27415e, 0x363e52, 0x823e34);

dress('rose', 'Tip Top', 'tunic', 'flowers', 'wide', 'solid', 'sneaker', 0, 0x93462d, 0xd58452, 0xc6aa82, 0xf2cf95);

dress('kent', 'Smart_Casual', 'plain', 'check', 'relaxed', 'denim', 'leather', 0, 0x2b5056, 0x649093, 0x3f4a61, 0xf0c682);
dress('ota', 'Smart_Casual', 'vest', 'plain', 'cargo', 'solid', 'sneaker', 0, 0x805947, 0xe8c992, 0x544f46, 0xc07b40);
dress('josef', 'Smart_Casual', 'hoodie', 'plain', 'wide', 'denim', 'sneaker', 0, 0x31435a, 0xddd6bf, 0x687f8d, 0xdc8a4c);

dress('gwen', 'Relaxed_Dresscode', 'open', 'window', 'plain', 'solid', 'leather', 25, 0x734358, 0xf0a99b, 0x3a3038, 0xd9c4aa);
dress('ela', 'Relaxed_Dresscode', 'suit', 'plain', 'wide', 'solid', 'leather', 25, 0xc5867a, 0x773338, 0x202939, 0x894433);
dress('edita', 'Relaxed_Dresscode', 'open', 'plain', 'relaxed', 'denim', 'leather', 25, 0x3c5453, 0xebc193, 0x6f8184, 0x8d5948);
dress('eva', 'Relaxed_Dresscode', 'suit', 'window', 'plain', 'solid', 'leather', 25, 0x3d4154, 0xb1acbd, 0x34333e, 0xd09978);

dress('michael', 'Office_Excursion', 'loose', 'plain', 'plain', 'solid', 'sneaker', 0, 0x759caf, 0x473f39, 0xcab190, 0xab4a37);
dress('marcel', 'Office_Excursion', 'plain', 'check', 'relaxed', 'solid', 'sneaker', 0, 0x783130, 0x162433, 0xc5ae85, 0xeee3ce);
dress('milan', 'Office_Excursion', 'work', 'plain', 'cargo', 'solid', 'runner', 0, 0x3e6260, 0x38413c, 0x807351, 0xd59b58);
dress('vitek', 'Office_Excursion', 'open', 'check', 'plain', 'solid', 'sneaker', 0, 0xc79053, 0x3a494c, 0x475761, 0xf1d4b8);

dress('zoey', 'BBQ_Barbara', 'open', 'flowers', 'relaxed', 'solid', 'sneaker', 25, 0x765a72, 0x394d61, 0xe1c4a0, 0xf0ce9e);
dress('dana', 'BBQ_Barbara', 'open', 'plain', 'plain', 'solid', 'sneaker', 25, 0x2b5351, 0xf7e3ba, 0xdfc9a3, 0x7c3330);
dress('kamila', 'BBQ_Barbara', 'work', 'plain', 'cargo', 'solid', 'sneaker', 25, 0xa35742, 0x363d41, 0x515855, 0xe5be88);
dress('natalie', 'BBQ_Barbara', 'bomber', 'chevron', 'plain', 'solid', 'sneaker', 25, 0x405270, 0xdbc8ad, 0x704852, 0xf3d3a4);

dress('luke', 'Casual_Weekday', 'loose', 'plain', 'cargo', 'solid', 'sneaker', 0, 0xc68b51, 0xb38456, 0x4b5249, 0x404054);
dress('radim', 'Casual_Weekday', 'plain', 'summit', 'relaxed', 'solid', 'runner', 0, 0x344a50, 0xe6cd91, 0x7e805e, 0xdf6235);
dress('martin', 'Casual_Weekday', 'plain', 'breton', 'wide', 'denim', 'sneaker', 0, 0xe5dbcb, 0x27444e, 0x557186, 0xb04a48);
dress('erik', 'Casual_Weekday', 'loose', 'summit', 'jogger', 'solid', 'sneaker', 0, 0xaa513a, 0xf0e4cd, 0x333842, 0x403a43);

dress('eliska', 'Stylish_Casual', 'bomber', 'quilt', 'relaxed', 'denim', 'sneaker', 25, 0xb97937, 0xeddcbb, 0x27394e, 0x804730);
dress('marketa', 'Stylish_Casual', 'open', 'check', 'wide', 'denim', 'runner', 25, 0x79344c, 0x253646, 0x627b96, 0xd5bc9b);
dress('monika', 'Stylish_Casual', 'vest', 'plain', 'jogger', 'solid', 'runner', 25, 0x457268, 0xe0c6a9, 0x303947, 0xc7815d);
dress('marie', 'Stylish_Casual', 'work', 'plain', 'cargo', 'solid', 'sneaker', 25, 0x425872, 0xdb9e61, 0x576257, 0xe6c099);

dress('vaclav', 'Skinny_Look', 'loose', 'chevron', 'plain', 'solid', 'sneaker', 0, 0x183324, 0xc6985f, 0x8c715e, 0xf0dfc8);
dress('robert', 'Skinny_Look', 'hoodie', 'plain', 'wide', 'denim', 'sneaker', 0, 0x923c3d, 0xd5cebd, 0x4c617a, 0xdfad71);

dress('marek', 'On the road', 'open', 'check', 'relaxed', 'denim', 'sneaker', 25, 0x344743, 0xb47942, 0x6a777e, 0xded2a6);
dress('ales', 'On the road', 'work', 'plain', 'cargo', 'solid', 'runner', 25, 0xae7042, 0x463d36, 0x485348, 0xebbe67);

dress('michal', 'Golf Day', 'plain', 'plain', 'relaxed', 'solid', 'sneaker', 0, 0x293752, 0xd7bb88, 0x48584d, 0xca643c);
dress('adam', 'Golf Day', 'loose', 'chevron', 'jogger', 'solid', 'runner', 0, 0xc9d4c7, 0x3b6865, 0x235255, 0xbc5d45);
dress('viktor', 'Golf Day', 'plain', 'breton', 'wide', 'denim', 'sneaker', 0, 0x7b433d, 0xf8d595, 0x576373, 0x364958);

dress('andrea', 'Stock_Exchange', 'plain', 'plain', 'wide', 'solid', 'leather', 0, 0xd4b39c, 0x7a5549, 0x63463b, 0x77322d);
dress('nikola', 'Stock_Exchange', 'vest', 'window', 'relaxed', 'solid', 'leather', 0, 0x4b535e, 0xf2e4d7, 0x3c4259, 0xca8257);
dress('barbora', 'Stock_Exchange', 'plain', 'window', 'plain', 'solid', 'leather', 0, 0x76908d, 0xc7cfb6, 0x303945, 0xa86441);

dress('petr', 'Relaxed_Office', 'plain', 'check', 'relaxed', 'denim', 'sneaker', 0, 0x923a29, 0x28333e, 0x364861, 0xddc49f);
dress('ivan', 'Relaxed_Office', 'loose', 'plain', 'wide', 'solid', 'sneaker', 0, 0x8f9b9b, 0x4a5967, 0x634944, 0xb47339);
dress('karel', 'Relaxed_Office', 'plain', 'window', 'cargo', 'solid', 'sneaker', 0, 0xb99672, 0x534233, 0x535742, 0xdfbf7d);

dress('jarmila', 'Summer_Lawyer', 'plain', 'plain', 'relaxed', 'solid', 'leather', 0, 0xb08a99, 0x734758, 0x503e49, 0xcb886b);
dress('simona', 'Summer_Lawyer', 'vest', 'plain', 'plain', 'solid', 'leather', 0, 0x254955, 0xebcdab, 0xb29f8b, 0x7d3f32);
dress('karolina', 'Summer_Lawyer', 'suit', 'window', 'wide', 'solid', 'leather', 0, 0x424456, 0xa09aaa, 0x454353, 0xd47352);

dress('matej', 'Suit_N_Tie', 'suit', 'plain', 'plain', 'solid', 'leather', 19, 0x3b4047, 0xa8c4d2, 0x383c42, 0x912937);
dress('patrik', 'Suit_N_Tie', 'suit', 'window', 'relaxed', 'solid', 'leather', 19, 0x675449, 0xb9a587, 0x51433a, 0x394764);
dress('libor', 'Suit_N_Tie', 'suit', 'plain', 'plain', 'solid', 'leather', 19, 0x242b41, 0xece5d2, 0x252a37, 0x684276);

dress('petra', 'Smart_Casual', 'hoodie', 'plain', 'jogger', 'solid', 'runner', 0, 0x863f55, 0xefcfb6, 0x483943, 0xd48c54);
dress('magda', 'Smart_Casual', 'vest', 'quilt', 'relaxed', 'denim', 'sneaker', 0, 0x3b5358, 0xd5b27e, 0x52667b, 0xd09856);
dress('blanka', 'Smart_Casual', 'loose', 'chevron', 'wide', 'solid', 'sneaker', 0, 0xab7654, 0x2e414a, 0x454640, 0xead8b3);

dress('lukas', 'New_Intern', 'plain', 'plain', 'relaxed', 'solid', 'leather', 0, 0x8da5b3, 0x40495b, 0x344154, 0x9d4d40);
dress('dominik', 'New_Intern', 'vest', 'plain', 'plain', 'solid', 'leather', 0, 0x2a4446, 0xe8d8ba, 0x303a3e, 0xa06a4e);
dress('dalibor', 'New_Intern', 'plain', 'check', 'wide', 'solid', 'leather', 0, 0x8b6c56, 0x404654, 0x3c3934, 0xf4d4aa);
dress('beata', 'New_Intern', 'plain', 'window', 'wide', 'solid', 'leather', 0, 0xa3b8bd, 0xeee3d7, 0x41494d, 0xbb745c);
dress('denisa', 'New_Intern', 'vest', 'plain', 'plain', 'solid', 'leather', 0, 0x844e54, 0xdbcec0, 0x413845, 0xd18b67);
dress('hana', 'New_Intern', 'plain', 'plain', 'relaxed', 'solid', 'leather', 0, 0xdbba89, 0x68422a, 0x6e5246, 0xc78553);

dress('jana', 'Office_Excursion', 'loose', 'plain', 'plain', 'solid', 'sneaker', 0, 0xae5c4b, 0x7c402f, 0xe1c9a2, 0xe1b076);
dress('michaela', 'Office_Excursion', 'tunic', 'flowers', 'relaxed', 'solid', 'sneaker', 0, 0x174953, 0x8eb599, 0xbe926f, 0xd6deaa);
dress('alena', 'Office_Excursion', 'plain', 'check', 'plain', 'solid', 'sneaker', 0, 0x345c7b, 0x1c3548, 0xb99e7f, 0xf0e2d4);

dress('zdenka', 'Open_Suit', 'suit', 'window', 'relaxed', 'solid', 'leather', 19, 0x343b51, 0x707b94, 0x313645, 0xb07d50);
dress('tereza', 'Open_Suit', 'open', 'plain', 'wide', 'denim', 'leather', 19, 0x795349, 0x4a3835, 0x5e7481, 0xd89e5e);
dress('pavla', 'Open_Suit', 'suit', 'plain', 'plain', 'solid', 'leather', 19, 0x788680, 0x637374, 0x444746, 0xca7883);

dress('ondra', 'Summer_Lawyer', 'plain', 'window', 'plain', 'solid', 'leather', 0, 0x85a1ad, 0xdfdcd3, 0x383e41, 0x7d3945);
dress('tomas', 'Summer_Lawyer', 'vest', 'plain', 'relaxed', 'solid', 'leather', 0, 0x6c584c, 0xeddaba, 0x343f42, 0x99563c);

dress('stepan', 'Relaxed_Dresscode', 'open', 'check', 'wide', 'denim', 'leather', 25, 0x4e6871, 0x27424e, 0x4b6173, 0xf1d3ac);
dress('roman', 'Relaxed_Dresscode', 'suit', 'plain', 'relaxed', 'solid', 'leather', 25, 0x51483e, 0x815641, 0xa48762, 0xb4764e);
dress('jan', 'Relaxed_Dresscode', 'work', 'plain', 'cargo', 'solid', 'leather', 25, 0x535945, 0x363934, 0x3f4440, 0xeaa249);
