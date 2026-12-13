-- THE CURRO CATS - Modo Historia (textos compartidos servidor + cliente)
-- ModuleScript en ReplicatedStorage. La logica de cada mision esta en StoryService.
-- Historia original: la banda de las Ratas Bandidas ha robado el MILICASH del banco
-- y Milica y Nene tienen que recuperarlo. Corta (8 misiones) y para todos los publicos.

local StoryConfig = {}

StoryConfig.Title = "LA GRAN ESTAFA DE LAS RATAS"

StoryConfig.Missions = {
	{
		id = "llegada",
		title = "Bienvenidos a Curro City",
		desc = "Explora la plaza, habla con el Abuelo Bigotes y recoge las monedas brillantes.",
		reward = 150, xp = 150,
		intro = {
			{ "Milica", "Por fin en Curro City! Dicen que es la ciudad mas divertida del mundo gatuno." },
			{ "Nene", "Yo solo quiero encontrar un sitio al sol para dormir la siesta..." },
			{ "Milica", "Mira, ese gato mayor de la plaza nos esta haciendo senas. Vamos!" },
		},
		outro = {
			{ "Abuelo Bigotes", "Anoche la banda de las Ratas Bandidas vacio el Banco MILICASH!" },
			{ "Abuelo Bigotes", "Su jefe, el Rey Rata, quiere quedarse con toda la ciudad." },
			{ "Milica", "Pues no lo vamos a permitir. Cuenta con nosotros, abuelo!" },
		},
	},
	{
		id = "ruedas",
		title = "Ruedas prestadas",
		desc = "Sube al coche del Abuelo y llega al Banco MILICASH antes de que se acabe el tiempo.",
		reward = 250, xp = 200, time = 100,
		intro = {
			{ "Abuelo Bigotes", "Llevaos mi viejo Zarpa Clasico. Corre mas de lo que parece!" },
			{ "Nene", "Yo conduzco! ...Bueno, conduce tu, que yo me mareo." },
		},
		outro = {
			{ "Inspectora Pelusa", "Llegais justo a tiempo! Las ratas estan escapando en una furgoneta!" },
			{ "Milica", "Pues a por ellas!" },
		},
	},
	{
		id = "persecucion",
		title = "Persecucion por la avenida",
		desc = "Sigue a la furgoneta de las ratas sin perderla de vista.",
		reward = 400, xp = 300,
		intro = {
			{ "Inspectora Pelusa", "No dejes que se alejen mas de una manzana. Pegate a ellos!" },
		},
		outro = {
			{ "Rata Bandida", "Nooo! Nuestra furgoneta! Se nos ha caido el mapa del tesoro!" },
			{ "Nene", "Un mapa... marca el Almacen de Pescado del puerto." },
		},
	},
	{
		id = "almacen",
		title = "El almacen de pescado",
		desc = "Entra a escondidas, recoge las 4 cajas doradas y sal sin que los guardias te vean.",
		reward = 500, xp = 350, time = 180,
		intro = {
			{ "Milica", "Aqui guardan el MILICASH robado, escondido en cajas de pescado." },
			{ "Nene", "Cuidado con las linternas de los guardias. Si te ven, nos pillan!" },
		},
		outro = {
			{ "Milica", "Las tenemos todas! Y hay una nota: 'Carrera en el Monte Bigote. Firmado: La Rayas'." },
		},
	},
	{
		id = "carrera",
		title = "Carrera en el Monte Bigote",
		desc = "Sube a la moto y gana a La Rayas pasando por todas las balizas.",
		reward = 600, xp = 400,
		intro = {
			{ "La Rayas", "Asi que sois vosotros los que molestais al Rey Rata..." },
			{ "La Rayas", "Ganadme en moto y os dire donde esconde la llave de la camara acorazada." },
			{ "Milica", "Trato hecho. Preparate para comer polvo!" },
		},
		outro = {
			{ "La Rayas", "Vale, vale... sois buenos. La llave esta en mi bolsillo. Tomad." },
			{ "La Rayas", "Pero ojo: las ratas os van a perseguir. Huid al puerto, alli hay un barco." },
		},
	},
	{
		id = "huida",
		title = "Huida al puerto",
		desc = "Las ratas te persiguen en coche. Llega al puerto sin que te alcancen.",
		reward = 700, xp = 450, time = 110,
		intro = {
			{ "Nene", "Ahi vienen! Tres coches de ratas!" },
			{ "Milica", "Agarrate fuerte, Nene. Al puerto, a toda velocidad!" },
		},
		outro = {
			{ "Capitan Raspa", "Subid, que zarpamos! Uf, por los pelos." },
			{ "Capitan Raspa", "Malas noticias: las ratas han invadido la Plaza de Milica!" },
		},
	},
	{
		id = "plaza",
		title = "Fiesta en la plaza",
		desc = "Atrapa a las 8 ratas que roban sacos de MILICASH en la plaza.",
		reward = 800, xp = 500, time = 100,
		intro = {
			{ "Abuelo Bigotes", "Estan por todas partes! Se llevan los sacos de monedas!" },
			{ "Milica", "Corre hacia ellas y atrapalas. Nene, tu por la izquierda!" },
		},
		outro = {
			{ "Rata Bandida", "Socorro! Que nos atrapan! Vamos a la Torre Bigote con el jefe!" },
			{ "Milica", "El Rey Rata esta en lo alto de la torre. Es hora del final!" },
		},
	},
	{
		id = "rey",
		title = "El Rey Rata",
		desc = "Sube a la Torre Bigote en el ascensor y atrapa 3 veces al Rey Rata en el tejado.",
		reward = 3000, xp = 1000, time = 150,
		intro = {
			{ "Rey Rata", "Jo jo jo! Curro City sera mia, y todo su MILICASH tambien!" },
			{ "Milica", "Eso ya lo veremos, rata coronada!" },
		},
		outro = {
			{ "Rey Rata", "Me rindo, me rindo! Devolvere todo el MILICASH... y pedire perdon." },
			{ "Alcaldesa Ronroneo", "Milica, Nene: sois los heroes de Curro City!" },
			{ "Alcaldesa Ronroneo", "Como premio: el Curro Dorado, el Tigre Hyper y 3000 MILICASH!" },
			{ "Nene", "Y ahora... la siesta. Por fin." },
		},
	},
}

-- Estrellas segun el tiempo que sobra (misiones con tiempo)
function StoryConfig.stars(timeLeft, total)
	if not total or total <= 0 then
		return 3
	end
	local k = timeLeft / total
	if k >= 0.45 then
		return 3
	elseif k >= 0.2 then
		return 2
	end
	return 1
end

return StoryConfig
