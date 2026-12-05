// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {IERC20} from '@openzeppelin/contracts/token/ERC20/IERC20.sol';
import {SafeERC20} from '@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol';
import {IERC721} from '@openzeppelin/contracts/token/ERC721/IERC721.sol';
import {IERC1155} from '@openzeppelin/contracts/token/ERC1155/IERC1155.sol';
import {ERC1155Holder} from '@openzeppelin/contracts/token/ERC1155/utils/ERC1155Holder.sol';

interface IOwnableContract {
    function owner() external view returns (address);
    function transferOwnership(address newOwner) external;
}

interface IOwnable2StepContract {
    function acceptOwnership() external;
}

/// Holds whatever a seller lists until the sale ends.
/// ERC721: one NFT, including physical-item receipts. ERC20: any token amount, such as tokenized
/// stocks, stablecoins or ERC-4626 vault shares. ERC1155: an amount of one edition. Ownership:
/// admin rights over a deployed Ownable contract.
abstract contract AssetEscrow is ERC1155Holder {
    using SafeERC20 for IERC20;

    enum Standard { ERC721, ERC20, ERC1155, Ownership }
    struct Asset { Standard standard; address token; uint256 id; uint256 amount; }

    /// Contract => the owner who announced they are handing it to this escrow.
    mapping(address => address) public ownershipReservedBy;
    /// Account => ERC-1155 balances it could not receive directly; claim with claimParked.
    mapping(address => Asset[]) private parked;

    event OwnershipReserved(address indexed target, address indexed owner);
    event AssetParked(address indexed account, uint256 index);
    error AssetInvalid();

    /// Step 1 of listing a contract: its current owner reserves it, then calls
    /// transferOwnership(escrow). Only the owner can reserve, so nobody else can list it.
    function reserveOwnership(address target) external {
        if (target.code.length == 0 || IOwnableContract(target).owner() != msg.sender) revert AssetInvalid();
        ownershipReservedBy[target] = msg.sender;
        emit OwnershipReserved(target, msg.sender);
    }

    /// Undo step 1 if the contract was handed over but never listed.
    function returnOwnership(address target) external {
        if (ownershipReservedBy[target] != msg.sender) revert AssetInvalid();
        delete ownershipReservedBy[target];
        if (IOwnableContract(target).owner() != address(this)) {
            try IOwnable2StepContract(target).acceptOwnership() {} catch {}
        }
        if (IOwnableContract(target).owner() == address(this)) IOwnableContract(target).transferOwnership(msg.sender);
    }

    function parkedFor(address account) external view returns (Asset[] memory) { return parked[account]; }

    /// An account that could not take an ERC-1155 transfer sends it to another address.
    function claimParked(uint256 index, address to) external {
        Asset[] storage list = parked[msg.sender];
        if (index >= list.length || to == address(0)) revert AssetInvalid();
        Asset memory asset = list[index];
        list[index] = list[list.length - 1];
        list.pop();
        IERC1155(asset.token).safeTransferFrom(address(this), to, asset.id, asset.amount, '');
    }

    function _checkAsset(Asset memory a) internal view {
        if (a.token.code.length == 0) revert AssetInvalid();
        if (a.standard == Standard.ERC721 && a.amount != 1) revert AssetInvalid();
        if (a.standard == Standard.ERC20 && (a.amount == 0 || a.id != 0)) revert AssetInvalid();
        if (a.standard == Standard.ERC1155 && a.amount == 0) revert AssetInvalid();
        if (a.standard == Standard.Ownership && (a.amount != 1 || a.id != 0)) revert AssetInvalid();
    }

    function _pull(Asset memory a, address from) internal {
        _checkAsset(a);
        if (a.standard == Standard.ERC721) {
            IERC721(a.token).transferFrom(from, address(this), a.id);
            if (IERC721(a.token).ownerOf(a.id) != address(this)) revert AssetInvalid();
        } else if (a.standard == Standard.ERC20) {
            IERC20 token = IERC20(a.token);
            uint256 before = token.balanceOf(address(this));
            token.safeTransferFrom(from, address(this), a.amount);
            if (token.balanceOf(address(this)) - before != a.amount) revert AssetInvalid();
        } else if (a.standard == Standard.ERC1155) {
            IERC1155 token = IERC1155(a.token);
            uint256 before = token.balanceOf(address(this), a.id);
            token.safeTransferFrom(from, address(this), a.id, a.amount, '');
            if (token.balanceOf(address(this), a.id) - before != a.amount) revert AssetInvalid();
        } else {
            if (ownershipReservedBy[a.token] != from) revert AssetInvalid();
            if (IOwnableContract(a.token).owner() != address(this)) {
                try IOwnable2StepContract(a.token).acceptOwnership() {} catch {}
            }
            if (IOwnableContract(a.token).owner() != address(this)) revert AssetInvalid();
            delete ownershipReservedBy[a.token];
        }
    }

    function _push(Asset memory a, address to) internal {
        if (a.standard == Standard.ERC721) {
            IERC721(a.token).transferFrom(address(this), to, a.id);
            if (IERC721(a.token).ownerOf(a.id) != to) revert AssetInvalid();
        } else if (a.standard == Standard.ERC20) {
            IERC20(a.token).safeTransfer(to, a.amount);
        } else if (a.standard == Standard.ERC1155) {
            // A winner that is a contract without an ERC-1155 receiver must not block settlement.
            try IERC1155(a.token).safeTransferFrom(address(this), to, a.id, a.amount, '') {}
            catch {
                parked[to].push(a);
                emit AssetParked(to, parked[to].length - 1);
            }
        } else {
            // Ownable2Step contracts leave the winner as pending owner; they call acceptOwnership.
            IOwnableContract(a.token).transferOwnership(to);
        }
    }
}
