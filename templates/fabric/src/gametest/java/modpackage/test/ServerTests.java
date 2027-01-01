package {{PACKAGE}}.test;

import net.fabricmc.fabric.api.gametest.v1.GameTest;
import net.fabricmc.loader.api.FabricLoader;
import net.minecraft.gametest.framework.GameTestHelper;
import {{PACKAGE}}.ModMain;

/** Rules of the mod, checked in a server without graphics. Add one @GameTest method for each rule. */
public class ServerTests {
	@GameTest
	public void theModIsLoaded(GameTestHelper helper) {
		helper.assertTrue(FabricLoader.getInstance().isModLoaded(ModMain.MOD_ID), "The mod did not load");
		helper.succeed();
	}
}
