-- Mini-marco de pruebas
local T = { passed = 0, failed = 0 }
function T.test(name, fn)
	local ok, err = xpcall(fn, function(e)
		return tostring(e) .. "\n" .. debug.traceback(nil, 2)
	end)
	if ok then
		T.passed += 1
		print("  ✓ " .. name)
	else
		T.failed += 1
		print("  ✗ " .. name .. "\n      " .. tostring(err):gsub("\n", "\n      "))
	end
end
function T.eq(a, b, msg)
	if a ~= b then
		error(`{msg or "valor"}: se esperaba {tostring(b)} y llegó {tostring(a)}`, 2)
	end
end
function T.ok(v, msg)
	if not v then
		error(msg or "condición falsa", 2)
	end
end
function T.near(a, b, tol, msg)
	if math.abs(a - b) > tol then
		error(`{msg or "valor"}: {a} no está a menos de {tol} de {b}`, 2)
	end
end
return T
