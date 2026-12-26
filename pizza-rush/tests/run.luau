-- lune run tests/run [nombre...]   Ejecuta los *.spec.luau indicados (o todos)
local fs = require("@lune/fs")
local process = require("@lune/process")
local T = require("./T")
local wanted = process.args
local start = os.clock()
for _, file in fs.readDir("tests") do
	local name = file:match("^(.+)%.spec%.luau$")
	if name and (#wanted == 0 or table.find(wanted, name)) then
		print(name)
		local t0 = os.clock()
		require("./" .. name .. ".spec")
		print(string.format("  (%.1f s)", os.clock() - t0))
	end
end
print(string.format("\n%d pruebas superadas, %d fallidas (%.1f s)", T.passed, T.failed, os.clock() - start))
if T.failed > 0 then
	process.exit(1)
end
